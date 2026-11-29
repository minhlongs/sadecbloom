import type { Role } from '@sadecbloom/shared';
import type { AsyncDbAdapter, SyncSqliteLike } from './db-adapter.js';

export interface CfAccessJwtClaims {
  email?: string;
  common_name?: string;
  sub?: string;
  aud: string | string[];
  iss: string;
  exp: number;
  nbf?: number;
  iat?: number;
}

export interface CfAccessJwk extends JsonWebKey {
  kid?: string;
  kty: string;
  alg?: string;
}

export type CfAccessVerifyHook = (
  token: string
) => Promise<CfAccessJwtClaims | null> | CfAccessJwtClaims | null;

export interface CfAccessConfig {
  teamDomain?: string;
  audience?: string;
  jwks?: readonly CfAccessJwk[];
  allowedMachineClientIds?: readonly string[];
  verifyJwt?: CfAccessVerifyHook;
  nowSec?: () => number;
}

export type AccessIdentityKind = 'HUMAN_IDENTITY' | 'MACHINE_IDENTITY';

export interface VerifiedHumanIdentity {
  kind: 'HUMAN_IDENTITY';
  email: string;
  sub: string;
  claims: CfAccessJwtClaims;
}

export interface VerifiedMachineIdentity {
  kind: 'MACHINE_IDENTITY';
  commonName: string;
  sub?: string;
  claims: CfAccessJwtClaims;
}

export type VerifiedAccessIdentity = VerifiedHumanIdentity | VerifiedMachineIdentity;

export type CfAccessVerifyResult =
  | { ok: true; claims: CfAccessJwtClaims; identity: VerifiedAccessIdentity }
  | { ok: false; status: 401; code: string; error: string };

export interface MappedAccessUser {
  id: string;
  username: string;
  displayName: string;
  role: Role;
  accessRole: 'FOUNDER_ADMIN' | 'FIELD_COLLECTOR' | 'AGENT_EVIDENCE_READER' | Role;
  identityKind: AccessIdentityKind;
  email?: string;
  commonName?: string;
  status: string;
}

export type ResolveAccessUserResult =
  | { ok: true; user: MappedAccessUser }
  | { ok: false; status: 403; code: 'ACCOUNT_REVOKED' | 'ACCESS_USER_UNMAPPED'; error: string };

interface JwtHeader {
  alg?: string;
  kid?: string;
  typ?: string;
}

const JWKS_CACHE_TTL_MS = 5 * 60 * 1000;
const NBF_CLOCK_SKEW_SEC = 30;

const jwksCache = new Map<string, { keys: CfAccessJwk[]; expiresAt: number }>();

export function clearJwksCache(): void {
  jwksCache.clear();
}

function decodeBase64UrlToBytes(input: string): Uint8Array {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(input.length / 4) * 4, '=');
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function decodeBase64UrlJson<T>(segment: string): T | null {
  try {
    const bytes = decodeBase64UrlToBytes(segment);
    const text = new TextDecoder().decode(bytes);
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

async function fetchJwks(teamDomain: string): Promise<CfAccessJwk[]> {
  const normalized = teamDomain.replace(/^https?:\/\//, '').replace(/\/+$/, '');
  const now = Date.now();
  const cached = jwksCache.get(normalized);
  if (cached && cached.expiresAt > now) {
    return cached.keys;
  }

  const url = `https://${normalized}/cdn-cgi/access/certs`;
  const res = await fetch(url, { method: 'GET' });
  if (!res.ok) {
    throw new Error(`Failed to fetch Cloudflare Access JWKS (${res.status})`);
  }
  const data = (await res.json()) as { keys?: CfAccessJwk[] };
  const keys = Array.isArray(data.keys) ? data.keys : [];
  jwksCache.set(normalized, { keys, expiresAt: now + JWKS_CACHE_TTL_MS });
  return keys;
}

function validateClaims(claims: CfAccessJwtClaims, config: CfAccessConfig): CfAccessVerifyResult {
  const nowSec = config.nowSec ? config.nowSec() : Math.floor(Date.now() / 1000);

  if (typeof claims.exp !== 'number' || !Number.isFinite(claims.exp) || claims.exp <= nowSec) {
    return { ok: false, status: 401, code: 'CF_ACCESS_EXPIRED', error: 'Cloudflare Access JWT has expired.' };
  }

  if (claims.nbf !== undefined) {
    if (typeof claims.nbf !== 'number' || !Number.isFinite(claims.nbf) || claims.nbf > nowSec + NBF_CLOCK_SKEW_SEC) {
      return {
        ok: false,
        status: 401,
        code: 'CF_ACCESS_NOT_YET_VALID',
        error: 'Cloudflare Access JWT is not yet valid (nbf).',
      };
    }
  }

  if (!config.audience || !config.audience.trim()) {
    return {
      ok: false,
      status: 401,
      code: 'CF_ACCESS_UNCONFIGURED',
      error: 'Cloudflare Access audience (CF_ACCESS_AUD) is not configured.',
    };
  }

  const audList = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!audList.includes(config.audience)) {
    return { ok: false, status: 401, code: 'CF_ACCESS_AUD_MISMATCH', error: 'Cloudflare Access audience mismatch.' };
  }

  if (config.teamDomain) {
    const normalized = config.teamDomain.replace(/^https?:\/\//, '').replace(/\/+$/, '');
    const expectedIss = `https://${normalized}`;
    if (claims.iss !== expectedIss) {
      return { ok: false, status: 401, code: 'CF_ACCESS_ISS_MISMATCH', error: 'Cloudflare Access issuer mismatch.' };
    }
  }

  const rawEmail = typeof claims.email === 'string' ? claims.email.trim() : '';
  if (rawEmail.length > 0) {
    const normalizedEmail = rawEmail.toLowerCase();
    const sub = typeof claims.sub === 'string' && claims.sub.trim().length > 0 ? claims.sub.trim() : normalizedEmail;
    return {
      ok: true,
      claims,
      identity: {
        kind: 'HUMAN_IDENTITY',
        email: normalizedEmail,
        sub,
        claims,
      },
    };
  }

  const rawCommonName = typeof claims.common_name === 'string' ? claims.common_name.trim() : '';
  if (rawCommonName.length > 0) {
    const allowlist = (config.allowedMachineClientIds ?? []).map((id) => id.trim()).filter(Boolean);
    if (allowlist.length === 0 || !allowlist.includes(rawCommonName)) {
      return {
        ok: false,
        status: 401,
        code: 'CF_ACCESS_MACHINE_UNTRUSTED',
        error: 'Cloudflare Access service token common_name is not allowlisted.',
      };
    }
    return {
      ok: true,
      claims,
      identity: {
        kind: 'MACHINE_IDENTITY',
        commonName: rawCommonName,
        sub: typeof claims.sub === 'string' ? claims.sub : undefined,
        claims,
      },
    };
  }

  return {
    ok: false,
    status: 401,
    code: 'CF_ACCESS_INVALID',
    error: 'Missing email or common_name claim in Access JWT.',
  };
}

export async function verifyCfAccessJwt(
  token: string | undefined,
  config: CfAccessConfig
): Promise<CfAccessVerifyResult> {
  if (!token || !token.trim()) {
    return { ok: false, status: 401, code: 'CF_ACCESS_REQUIRED', error: 'Cloudflare Access JWT assertion is required.' };
  }

  if (config.verifyJwt) {
    try {
      const claims = await config.verifyJwt(token);
      if (!claims) {
        return { ok: false, status: 401, code: 'CF_ACCESS_INVALID', error: 'Invalid Cloudflare Access JWT.' };
      }
      return validateClaims(claims, config);
    } catch {
      return { ok: false, status: 401, code: 'CF_ACCESS_INVALID', error: 'Cloudflare Access JWT verification failed.' };
    }
  }

  const parts = token.split('.');
  if (parts.length !== 3) {
    return { ok: false, status: 401, code: 'CF_ACCESS_INVALID', error: 'Malformed Cloudflare Access JWT.' };
  }

  const [headerB64, payloadB64, signatureB64] = parts as [string, string, string];
  const header = decodeBase64UrlJson<JwtHeader>(headerB64);
  const claims = decodeBase64UrlJson<CfAccessJwtClaims>(payloadB64);
  if (!header || !claims || header.alg !== 'RS256') {
    return { ok: false, status: 401, code: 'CF_ACCESS_INVALID', error: 'Unsupported or malformed Access JWT header.' };
  }

  let keys: readonly CfAccessJwk[];
  try {
    if (config.jwks && config.jwks.length > 0) {
      keys = config.jwks;
    } else if (config.teamDomain) {
      keys = await fetchJwks(config.teamDomain);
    } else {
      return { ok: false, status: 401, code: 'CF_ACCESS_UNCONFIGURED', error: 'Cloudflare Access JWKS is not configured.' };
    }
  } catch {
    return { ok: false, status: 401, code: 'CF_ACCESS_JWKS_ERROR', error: 'Unable to load Cloudflare Access signing keys.' };
  }

  const matchingKeys = header.kid ? keys.filter((k) => k.kid === header.kid) : keys;
  const candidateKeys = matchingKeys.length > 0 ? matchingKeys : keys;

  const signingInput = new TextEncoder().encode(`${headerB64}.${payloadB64}`);
  const signatureBytes = decodeBase64UrlToBytes(signatureB64);
  const signatureBuffer = new Uint8Array(signatureBytes).buffer;
  const dataBuffer = new Uint8Array(signingInput).buffer;

  let verified = false;
  for (const jwk of candidateKeys) {
    try {
      const cryptoKey = await globalThis.crypto.subtle.importKey(
        'jwk',
        jwk,
        { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
        false,
        ['verify']
      );
      const ok = await globalThis.crypto.subtle.verify(
        'RSASSA-PKCS1-v1_5',
        cryptoKey,
        signatureBuffer,
        dataBuffer
      );
      if (ok) {
        verified = true;
        break;
      }
    } catch {
      // Try next candidate JWK
    }
  }

  if (!verified) {
    return { ok: false, status: 401, code: 'CF_ACCESS_INVALID_SIGNATURE', error: 'Cloudflare Access JWT signature invalid.' };
  }

  return validateClaims(claims, config);
}

export function mapRoleToAccessRole(
  role: Role
): 'FOUNDER_ADMIN' | 'FIELD_COLLECTOR' | 'AGENT_EVIDENCE_READER' | Role {
  if (role === 'FOUNDER') return 'FOUNDER_ADMIN';
  if (role === 'FIELD_AGENT' || role === 'FIELD_LEAD') return 'FIELD_COLLECTOR';
  if (role === 'ENGINEERING_AGENT') return 'AGENT_EVIDENCE_READER';
  return role;
}

export function resolveAccessUser(db: SyncSqliteLike, email: string): ResolveAccessUserResult {
  const normalized = email.trim().toLowerCase();
  const row = db.get<{
    id: string;
    username: string;
    display_name: string;
    role: Role;
    status: string;
  }>('SELECT id, username, display_name, role, status FROM users WHERE LOWER(username) = ?', [
    normalized,
  ] as never[]);

  if (!row) {
    return {
      ok: false,
      status: 403,
      code: 'ACCESS_USER_UNMAPPED',
      error: 'Cloudflare Access identity is not mapped to an authorized user.',
    };
  }

  if (row.status !== 'ACTIVE') {
    return {
      ok: false,
      status: 403,
      code: 'ACCOUNT_REVOKED',
      error: 'Tài khoản đã bị tạm khóa hoặc thu hồi quyền truy cập.',
    };
  }

  return {
    ok: true,
    user: {
      id: row.id,
      username: row.username,
      displayName: row.display_name,
      role: row.role,
      accessRole: mapRoleToAccessRole(row.role),
      identityKind: 'HUMAN_IDENTITY',
      email: normalized,
      status: row.status,
    },
  };
}

export async function resolveAccessIdentityAsync(
  db: AsyncDbAdapter,
  identity: VerifiedAccessIdentity
): Promise<ResolveAccessUserResult> {
  if (identity.kind === 'MACHINE_IDENTITY') {
    const row = await db.first<{
      id: string;
      username: string;
      display_name: string;
      role: Role;
      status: string;
    }>(
      `SELECT id, username, display_name, role, status
       FROM users
       WHERE service_token_client_id = ? OR LOWER(username) = LOWER(?)
       LIMIT 1`,
      [identity.commonName, identity.commonName]
    );

    if (row) {
      if (row.status !== 'ACTIVE') {
        return {
          ok: false,
          status: 403,
          code: 'ACCOUNT_REVOKED',
          error: 'Machine service account has been suspended or revoked.',
        };
      }
      return {
        ok: true,
        user: {
          id: row.id,
          username: row.username,
          displayName: row.display_name,
          role: row.role,
          accessRole: 'AGENT_EVIDENCE_READER',
          identityKind: 'MACHINE_IDENTITY',
          commonName: identity.commonName,
          status: row.status,
        },
      };
    }

    return {
      ok: true,
      user: {
        id: `machine:${identity.commonName}`,
        username: identity.commonName,
        displayName: `Orca Machine (${identity.commonName})`,
        role: 'ENGINEERING_AGENT',
        accessRole: 'AGENT_EVIDENCE_READER',
        identityKind: 'MACHINE_IDENTITY',
        commonName: identity.commonName,
        status: 'ACTIVE',
      },
    };
  }

  const normalized = identity.email.trim().toLowerCase();
  const row = await db.first<{
    id: string;
    username: string;
    display_name: string;
    role: Role;
    status: string;
  }>(
    `SELECT id, username, display_name, role, status
     FROM users
     WHERE LOWER(username) = ? OR LOWER(COALESCE(email, '')) = ?
     LIMIT 1`,
    [normalized, normalized]
  );

  if (!row) {
    return {
      ok: false,
      status: 403,
      code: 'ACCESS_USER_UNMAPPED',
      error: 'Cloudflare Access identity is not mapped to an authorized user.',
    };
  }

  if (row.status !== 'ACTIVE') {
    return {
      ok: false,
      status: 403,
      code: 'ACCOUNT_REVOKED',
      error: 'Tài khoản đã bị tạm khóa hoặc thu hồi quyền truy cập.',
    };
  }

  return {
    ok: true,
    user: {
      id: row.id,
      username: row.username,
      displayName: row.display_name,
      role: row.role,
      accessRole: mapRoleToAccessRole(row.role),
      identityKind: 'HUMAN_IDENTITY',
      email: normalized,
      status: row.status,
    },
  };
}
