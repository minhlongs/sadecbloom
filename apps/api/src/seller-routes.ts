import type { Hono, Context } from 'hono';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import crypto from 'node:crypto';
import type { LocalSqliteDb } from './db.js';
import {
  newId,
  hashToken,
  recordAudit,
  recordOperationalEvent,
} from './security.js';
import {
  calculateDeterministicQuote,
  DeterministicSyntheticAdapter,
  generateQuotePdfBytes,
  sanitizeForEngineeringTask,
  sanitizeSpreadsheetCell,
  stripJpegExifSegments,
  type TradingUnit,
  type ShippingMode,
  type DiscountType,
  type PricingLineInput,
  type QuoteSnapshotForPdf,
} from '@sadecbloom/shared';

export interface SellerAuthContext {
  sellerUserId: string;
  tenantId: string;
  displayName: string;
  role: 'SELLER_OWNER' | 'SELLER_OPERATOR' | 'SELLER_VIEWER';
  csrfToken: string;
  sessionId: string;
}

const SELLER_COOKIE = 'sb_seller_session';
const STALE_PRICE_DAYS = 7;
const STALE_INVENTORY_HOURS = 72; // Per Research: inventory freshness STALE after 72h
const adapter = new DeterministicSyntheticAdapter();

function getSellerSession(db: LocalSqliteDb, c: Context): SellerAuthContext | null {
  const rawToken =
    getCookie(c, SELLER_COOKIE) ??
    (c.req.header('x-seller-token')?.trim() || undefined);
  if (!rawToken) return null;
  const tokenHash = hashToken(rawToken);
  const row = db.get<{
    session_id: string;
    seller_user_id: string;
    tenant_id: string;
    display_name: string;
    role: 'SELLER_OWNER' | 'SELLER_OPERATOR' | 'SELLER_VIEWER';
    csrf_token: string;
    expires_at: string;
    revoked_at: string | null;
    is_active: number;
    tenant_status: string;
  }>(
    `SELECT s.id AS session_id, s.seller_user_id, s.tenant_id, u.display_name, u.role,
            s.csrf_token, s.expires_at, s.revoked_at, u.is_active, t.status AS tenant_status
     FROM seller_sessions s
     JOIN seller_users u ON u.id = s.seller_user_id
     JOIN seller_tenants t ON t.id = s.tenant_id
     WHERE s.token_hash = ?`,
    [tokenHash]
  );

  if (!row) return null;
  if (row.revoked_at) return null;
  if (row.is_active !== 1 || row.tenant_status !== 'ACTIVE') return null;
  if (new Date(row.expires_at).getTime() <= Date.now()) return null;

  return {
    sellerUserId: row.seller_user_id,
    tenantId: row.tenant_id,
    displayName: row.display_name,
    role: row.role,
    csrfToken: row.csrf_token,
    sessionId: row.session_id,
  };
}

function requireSellerAuth(
  db: LocalSqliteDb,
  c: Context,
  allowedRoles?: Array<'SELLER_OWNER' | 'SELLER_OPERATOR' | 'SELLER_VIEWER'>
): { auth: SellerAuthContext } | { errorResponse: Response } {
  const auth = getSellerSession(db, c);
  if (!auth) {
    return { errorResponse: c.json({ error: 'Yêu cầu đăng nhập tài khoản nhà vườn.' }, 401) };
  }
  if (allowedRoles && !allowedRoles.includes(auth.role)) {
    return { errorResponse: c.json({ error: 'Không đủ quyền thực hiện thao tác này.' }, 403) };
  }
  const method = c.req.method.toUpperCase();
  const usesHeaderToken = Boolean(c.req.header('x-seller-token')?.trim());
  if (!usesHeaderToken && !['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    const csrf = c.req.header('x-csrf-token')?.trim();
    if (!csrf || csrf !== auth.csrfToken) {
      return { errorResponse: c.json({ error: 'Thiếu hoặc sai CSRF token.' }, 403) };
    }
  }
  return { auth };
}

function isStalePriceTimestamp(iso: string | null | undefined): boolean {
  if (!iso) return true;
  const ageMs = Date.now() - new Date(iso).getTime();
  return ageMs > STALE_PRICE_DAYS * 24 * 60 * 60 * 1000;
}

function isStaleInventoryTimestamp(iso: string | null | undefined): boolean {
  if (!iso) return true;
  const ageMs = Date.now() - new Date(iso).getTime();
  return ageMs > STALE_INVENTORY_HOURS * 60 * 60 * 1000;
}

function isSyntheticEnvAllowed(): boolean {
  const envMode = process.env.SADECBLOOM_ENV ?? 'local_synthetic';
  return envMode === 'local_synthetic';
}

export function registerSellerRoutes(
  app: Hono<{ Variables: Record<string, unknown> }>,
  db: LocalSqliteDb
): void {
  // ==========================================================================
  // 1. Seller Authentication (Synthetic Phone OTP / Magic Link — Local Fixture)
  // ==========================================================================
  app.post('/api/seller/auth/request-otp', async (c) => {
    if (!isSyntheticEnvAllowed()) {
      return c.json({ error: 'OTP mô phỏng bị khóa trong môi trường không phải local_synthetic.', code: 'SYNTHETIC_OTP_BLOCKED' }, 403);
    }
    const body = (await c.req.json().catch(() => null)) as { phone?: string } | null;
    const phone = body?.phone?.trim();
    if (!phone) {
      return c.json({ error: 'Vui lòng nhập số điện thoại.' }, 400);
    }
    const user = db.get<{ id: string; display_name: string; otp_dev_code: string | null }>(
      `SELECT id, display_name, otp_dev_code FROM seller_users WHERE phone_e164 = ? AND is_active = 1`,
      [phone]
    );
    if (!user) {
      return c.json({ error: 'Số điện thoại chưa được đăng ký trong chế độ mô phỏng.' }, 404);
    }
    return c.json({
      ok: true,
      mode: 'SYNTHETIC_DEV_FIXTURE',
      message: 'Mã OTP mô phỏng cục bộ đã sẵn sàng (không gửi SMS thật, 0 chi phí).',
      devHint: 'Sử dụng mã fixture 123456 để xác thực cục bộ.',
    });
  });

  app.post('/api/seller/auth/verify-otp', async (c) => {
    if (!isSyntheticEnvAllowed()) {
      return c.json({ error: 'OTP mô phỏng bị khóa trong môi trường không phải local_synthetic.', code: 'SYNTHETIC_OTP_BLOCKED' }, 403);
    }
    const body = (await c.req.json().catch(() => null)) as { phone?: string; otp?: string } | null;
    const phone = body?.phone?.trim();
    const otp = body?.otp?.trim();
    if (!phone || !otp) {
      return c.json({ error: 'Thiếu số điện thoại hoặc mã OTP.' }, 400);
    }

    const user = db.get<{
      id: string;
      tenant_id: string;
      display_name: string;
      role: 'SELLER_OWNER' | 'SELLER_OPERATOR' | 'SELLER_VIEWER';
      otp_dev_code: string | null;
    }>(
      `SELECT id, tenant_id, display_name, role, otp_dev_code
       FROM seller_users WHERE phone_e164 = ? AND is_active = 1`,
      [phone]
    );

    if (!user || !user.otp_dev_code || user.otp_dev_code !== otp) {
      return c.json({ error: 'Mã OTP không chính xác.' }, 401);
    }

    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = hashToken(rawToken);
    const csrfToken = crypto.randomBytes(16).toString('hex');
    const sessionId = newId('ssess');
    const now = new Date().toISOString();
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

    db.run(
      `INSERT INTO seller_sessions (id, seller_user_id, tenant_id, token_hash, csrf_token, expires_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [sessionId, user.id, user.tenant_id, tokenHash, csrfToken, expiresAt, now]
    );

    setCookie(c, SELLER_COOKIE, rawToken, {
      httpOnly: true,
      sameSite: 'Lax',
      path: '/',
      maxAge: 86400,
    });

    recordAudit(db, {
      actorId: user.id,
      actorRole: null,
      action: 'SELLER_LOGIN_SYNTHETIC',
      resourceType: 'SELLER_SESSION',
      resourceId: sessionId,
      outcome: 'SUCCESS',
      metadata: { tenantId: user.tenant_id, sellerRole: user.role },
    });

    return c.json({
      ok: true,
      mode: 'SYNTHETIC_LOCAL',
      token: rawToken,
      csrfToken,
      user: {
        id: user.id,
        tenantId: user.tenant_id,
        displayName: user.display_name,
        role: user.role,
      },
    });
  });

  app.get('/api/seller/auth/me', (c) => {
    const res = requireSellerAuth(db, c);
    if ('errorResponse' in res) return res.errorResponse;
    const tenant = db.get<{
      id: string;
      business_name: string;
      area: string;
      plan_tier: string;
      monthly_ai_quota: number;
    }>(
      `SELECT id, business_name, area, plan_tier, monthly_ai_quota FROM seller_tenants WHERE id = ?`,
      [res.auth.tenantId]
    );
    return c.json({
      user: res.auth,
      tenant,
      flags: {
        executionLane: 'LANE_1_LOCAL_SYNTHETIC',
        realAudioProcessing: 'HOLD',
        crossBorderProcessing: 'HOLD',
        commercialPayment: 'HOLD',
        productionDeployment: 'HOLD',
      },
    });
  });

  app.post('/api/seller/auth/logout', (c) => {
    const res = requireSellerAuth(db, c);
    if ('errorResponse' in res) return res.errorResponse;
    db.run(`UPDATE seller_sessions SET revoked_at = ? WHERE id = ?`, [
      new Date().toISOString(),
      res.auth.sessionId,
    ]);
    deleteCookie(c, SELLER_COOKIE, { path: '/' });
    return c.json({ ok: true });
  });

  // ==========================================================================
  // 2. Private Catalog Engine (Server-derived tenant_id only)
  // ==========================================================================
  app.get('/api/seller/catalog', (c) => {
    const res = requireSellerAuth(db, c);
    if ('errorResponse' in res) return res.errorResponse;
    const q = (c.req.query('q') ?? '').trim().toLowerCase();
    const includeArchived = c.req.query('archived') === '1';

    const rows = db.all<Record<string, unknown>>(
      `SELECT * FROM seller_catalog_products
       WHERE tenant_id = ? ${includeArchived ? '' : 'AND archived_at IS NULL'}
       ORDER BY updated_at DESC`,
      [res.auth.tenantId]
    );

    const filtered = q
      ? rows.filter(
          (r) =>
            String(r.local_name ?? '').toLowerCase().includes(q) ||
            String(r.sku ?? '').toLowerCase().includes(q) ||
            String(r.trade_name ?? '').toLowerCase().includes(q)
        )
      : rows;

    const items = filtered.map((r) => ({
      ...r,
      isStalePrice: isStalePriceTimestamp(r.price_confirmed_at as string | null),
      isStaleAvailability: isStaleInventoryTimestamp(r.availability_updated_at as string | null),
    }));

    return c.json({ items, total: items.length });
  });

  app.get('/api/seller/catalog/:id', (c) => {
    const res = requireSellerAuth(db, c);
    if ('errorResponse' in res) return res.errorResponse;
    const id = c.req.param('id');
    const row = db.get<Record<string, unknown>>(
      `SELECT * FROM seller_catalog_products WHERE id = ? AND tenant_id = ?`,
      [id, res.auth.tenantId]
    );
    if (!row) {
      return c.json({ error: 'Không tìm thấy sản phẩm trong danh mục của bạn.' }, 404);
    }
    const aliases = db.all<{ id: string; alias_text: string }>(
      `SELECT id, alias_text FROM seller_product_aliases WHERE product_id = ? AND tenant_id = ?`,
      [id, res.auth.tenantId]
    );
    return c.json({
      product: {
        ...row,
        aliases,
        isStalePrice: isStalePriceTimestamp(row.price_confirmed_at as string | null),
        isStaleAvailability: isStaleInventoryTimestamp(row.availability_updated_at as string | null),
      },
    });
  });

  app.post('/api/seller/catalog', async (c) => {
    const res = requireSellerAuth(db, c, ['SELLER_OWNER', 'SELLER_OPERATOR']);
    if ('errorResponse' in res) return res.errorResponse;
    const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body.localName !== 'string' || !body.localName.trim()) {
      return c.json({ error: 'Thiếu tên sản phẩm (localName).' }, 400);
    }
    const tradingUnit = String(body.tradingUnit ?? 'chau') as TradingUnit;
    if (!['cap', 'chau', 'cay', 'bau', 'gio', 'thung'].includes(tradingUnit)) {
      return c.json({ error: 'Đơn vị tính không hợp lệ.' }, 400);
    }
    const price =
      body.confirmedUnitPriceVnd === null || body.confirmedUnitPriceVnd === undefined
        ? null
        : Number(body.confirmedUnitPriceVnd);
    if (price !== null && (!Number.isInteger(price) || price < 0)) {
      return c.json({ error: 'Đơn giá phải là số nguyên VNĐ không âm.' }, 400);
    }

    const id = newId('prod');
    const now = new Date().toISOString();
    const sku =
      typeof body.sku === 'string' && body.sku.trim()
        ? sanitizeSpreadsheetCell(body.sku)
        : `SKU-${Date.now().toString(36).toUpperCase()}`;

    try {
      db.run(
        `INSERT INTO seller_catalog_products (
          id, tenant_id, sku, local_name, trade_name, flower_color, pot_spec,
          trading_unit, min_order_qty, confirmed_unit_price_vnd, price_confirmed_at,
          availability_status, availability_updated_at, delivery_terms, version, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
        [
          id,
          res.auth.tenantId, // Always server-derived, never trust client tenant_id
          sku,
          sanitizeSpreadsheetCell(body.localName),
          typeof body.tradeName === 'string' ? sanitizeSpreadsheetCell(body.tradeName) : null,
          typeof body.flowerColor === 'string' ? body.flowerColor.trim() : null,
          typeof body.potSpec === 'string' ? body.potSpec.trim() : null,
          tradingUnit,
          Number.isInteger(Number(body.minOrderQty)) && Number(body.minOrderQty) >= 1
            ? Number(body.minOrderQty)
            : 1,
          price,
          price !== null ? now : null,
          typeof body.availabilityStatus === 'string'
            ? body.availabilityStatus
            : 'SELLER_DECLARED_AVAILABLE',
          now,
          typeof body.deliveryTerms === 'string' ? body.deliveryTerms.trim() : null,
          now,
          now,
        ]
      );
    } catch {
      return c.json({ error: 'SKU đã tồn tại trong danh mục của bạn.' }, 409);
    }

    recordOperationalEvent(db, {
      entityType: 'SELLER_CATALOG',
      entityId: id,
      action: 'seller.catalog_item_created',
      actorId: res.auth.sellerUserId,
      actorRole: null,
      summary: `Tạo sản phẩm danh mục ${sku} (SYNTHETIC_ONLY)`,
    });

    return c.json({ id, sku, tenantId: res.auth.tenantId }, 201);
  });

  app.patch('/api/seller/catalog/:id', async (c) => {
    const res = requireSellerAuth(db, c, ['SELLER_OWNER', 'SELLER_OPERATOR']);
    if ('errorResponse' in res) return res.errorResponse;
    const id = c.req.param('id');
    const existing = db.get<{ id: string }>(
      `SELECT id FROM seller_catalog_products WHERE id = ? AND tenant_id = ?`,
      [id, res.auth.tenantId]
    );
    if (!existing) {
      return c.json({ error: 'Không tìm thấy sản phẩm hoặc không có quyền chỉnh sửa.' }, 404);
    }
    const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) return c.json({ error: 'Payload không hợp lệ.' }, 400);

    const now = new Date().toISOString();
    const price =
      body.confirmedUnitPriceVnd !== undefined
        ? body.confirmedUnitPriceVnd === null
          ? null
          : Number(body.confirmedUnitPriceVnd)
        : undefined;
    if (price !== undefined && price !== null && (!Number.isInteger(price) || price < 0)) {
      return c.json({ error: 'Đơn giá phải là số nguyên VNĐ không âm.' }, 400);
    }

    db.run(
      `UPDATE seller_catalog_products
       SET local_name = COALESCE(?, local_name),
           confirmed_unit_price_vnd = CASE WHEN ? = 1 THEN ? ELSE confirmed_unit_price_vnd END,
           price_confirmed_at = CASE WHEN ? = 1 THEN ? ELSE price_confirmed_at END,
           availability_status = COALESCE(?, availability_status),
           availability_updated_at = ?,
           version = version + 1,
           updated_at = ?
       WHERE id = ? AND tenant_id = ?`,
      [
        typeof body.localName === 'string' ? sanitizeSpreadsheetCell(body.localName) : null,
        price !== undefined ? 1 : 0,
        price ?? null,
        price !== undefined ? 1 : 0,
        price !== null ? now : null,
        typeof body.availabilityStatus === 'string' ? body.availabilityStatus : null,
        now,
        now,
        id,
        res.auth.tenantId,
      ]
    );

    return c.json({ ok: true, id });
  });

  app.post('/api/seller/catalog/:id/archive', (c) => {
    const res = requireSellerAuth(db, c, ['SELLER_OWNER', 'SELLER_OPERATOR']);
    if ('errorResponse' in res) return res.errorResponse;
    const id = c.req.param('id');
    const info = db.run(
      `UPDATE seller_catalog_products SET archived_at = ?, updated_at = ? WHERE id = ? AND tenant_id = ?`,
      [new Date().toISOString(), new Date().toISOString(), id, res.auth.tenantId]
    );
    if (info.changes === 0) {
      return c.json({ error: 'Không tìm thấy sản phẩm.' }, 404);
    }
    return c.json({ ok: true, id, archived: true });
  });

  // ==========================================================================
  // 3. Private Media Assets (Tenant ACL + Validation + EXIF Stripped Flag)
  // ==========================================================================
  app.post('/api/seller/media', async (c) => {
    const res = requireSellerAuth(db, c, ['SELLER_OWNER', 'SELLER_OPERATOR']);
    if ('errorResponse' in res) return res.errorResponse;
    const body = (await c.req.json().catch(() => null)) as {
      kind?: string;
      mimeType?: string;
      sizeBytes?: number;
      sha256Hash?: string;
      imageBase64?: string;
      isRealCustomerAudio?: boolean;
    } | null;

    if (!body) return c.json({ error: 'Payload không hợp lệ.' }, 400);

    // S20: Real audio processing strictly blocked while HOLD
    if (body.isRealCustomerAudio || body.kind === 'AUDIO_REAL') {
      return c.json(
        {
          error: 'REAL_AUDIO_PROCESSING đang ở trạng thái HOLD. Chỉ cho phép fixture mô phỏng cục bộ.',
          code: 'REAL_AUDIO_HOLD',
        },
        403
      );
    }

    const allowedMimes = ['image/jpeg', 'image/png', 'image/webp', 'audio/webm', 'audio/wav'];
    if (!body.mimeType || !allowedMimes.includes(body.mimeType)) {
      return c.json({ error: 'Định dạng tệp không được hỗ trợ hoặc không an toàn.' }, 400);
    }
    if (!body.sizeBytes || !Number.isInteger(body.sizeBytes) || body.sizeBytes <= 0 || body.sizeBytes > 10_485_760) {
      return c.json({ error: 'Kích thước tệp vượt giới hạn cho phép (tối đa 10MB).' }, 400);
    }

    let strippedExifBytes = 0;
    let effectiveSize = body.sizeBytes;
    let effectiveSha = body.sha256Hash?.trim() || '';

    if (body.imageBase64 && body.mimeType === 'image/jpeg') {
      const rawBytes = new Uint8Array(Buffer.from(body.imageBase64, 'base64'));
      const stripped = stripJpegExifSegments(rawBytes);
      strippedExifBytes = stripped.strippedBytes;
      effectiveSize = stripped.cleaned.length;
      effectiveSha = crypto.createHash('sha256').update(stripped.cleaned).digest('hex');
    }

    const sha = effectiveSha || crypto.randomBytes(16).toString('hex');
    const dup = db.get<{ id: string }>(
      `SELECT id FROM seller_media_assets WHERE tenant_id = ? AND sha256_hash = ?`,
      [res.auth.tenantId, sha]
    );
    if (dup) {
      return c.json({ id: dup.id, duplicate: true, exifStripped: true, strippedExifBytes }, 200);
    }

    const id = newId('med');
    const now = new Date().toISOString();
    db.run(
      `INSERT INTO seller_media_assets (
        id, tenant_id, kind, mime_type, size_bytes, sha256_hash, exif_stripped,
        storage_key, data_classification, created_by, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, 1, ?, 'SYNTHETIC_ONLY', ?, ?)`,
      [
        id,
        res.auth.tenantId,
        body.kind === 'AUDIO_SYNTHETIC_FIXTURE' ? 'AUDIO_SYNTHETIC_FIXTURE' : 'PHOTO',
        body.mimeType,
        effectiveSize,
        sha,
        `private/${res.auth.tenantId}/${id}`,
        res.auth.sellerUserId,
        now,
      ]
    );
    return c.json({ id, duplicate: false, exifStripped: true, strippedExifBytes, cleanedSha256: sha }, 201);
  });

  app.get('/api/seller/media/:id', (c) => {
    const res = requireSellerAuth(db, c);
    if ('errorResponse' in res) return res.errorResponse;
    const id = c.req.param('id');
    const row = db.get<Record<string, unknown>>(
      `SELECT id, tenant_id, kind, mime_type, size_bytes, sha256_hash, exif_stripped, created_at
       FROM seller_media_assets WHERE id = ? AND tenant_id = ?`,
      [id, res.auth.tenantId]
    );
    if (!row) {
      return c.json({ error: 'Không tìm thấy tệp hoặc bị từ chối truy cập chéo tenant.' }, 404);
    }
    return c.json({ media: row });
  });

  // ==========================================================================
  // 4. AI Extraction (Synthetic Local Adapter + Atomic Quota + Real Audio Guard)
  // ==========================================================================
  app.post('/api/seller/extract', async (c) => {
    const res = requireSellerAuth(db, c, ['SELLER_OWNER', 'SELLER_OPERATOR']);
    if ('errorResponse' in res) return res.errorResponse;

    const body = (await c.req.json().catch(() => null)) as {
      inputKind?: 'VOICE_SYNTHETIC' | 'PHOTO_SYNTHETIC' | 'VOICE_PHOTO_SYNTHETIC';
      transcriptText?: string;
      photoLabelText?: string;
      simulateFailure?: 'TIMEOUT' | 'MALFORMED_JSON' | null;
      isRealAudio?: boolean;
    } | null;

    if (!body || !body.inputKind) {
      return c.json({ error: 'Thiếu loại đầu vào trích xuất.' }, 400);
    }

    // S20: Block real audio while HOLD
    if (body.isRealAudio) {
      return c.json(
        {
          error: 'Xử lý âm thanh thật đang ở trạng thái HOLD. Vui lòng dùng dữ liệu mô phỏng hoặc nhập thủ công.',
          code: 'REAL_AUDIO_HOLD',
        },
        403
      );
    }

    const periodYm = new Date().toISOString().slice(0, 7);
    const now = new Date().toISOString();

    // S15: Atomic quota reservation inside BEGIN IMMEDIATE transaction
    let quotaExceeded = false;
    db.transaction(() => {
      db.run(
        `INSERT OR IGNORE INTO seller_quota_periods (id, tenant_id, period_ym, quota_limit, used_count, failed_count, estimated_cost_vnd, updated_at)
         SELECT ?, id, ?, monthly_ai_quota, 0, 0, 0, ? FROM seller_tenants WHERE id = ?`,
        [`qp_${res.auth.tenantId}_${periodYm}`, periodYm, now, res.auth.tenantId]
      );
      const updated = db.run(
        `UPDATE seller_quota_periods
         SET used_count = used_count + 1, updated_at = ?
         WHERE tenant_id = ? AND period_ym = ? AND used_count < quota_limit`,
        [now, res.auth.tenantId, periodYm]
      );
      if (updated.changes === 0) {
        quotaExceeded = true;
      }
    });

    if (quotaExceeded) {
      recordOperationalEvent(db, {
        entityType: 'SELLER_QUOTA',
        entityId: res.auth.tenantId,
        action: 'seller.quota_exhausted',
        actorId: res.auth.sellerUserId,
        actorRole: null,
        summary: `Hết hạn mức AI tháng ${periodYm} — chuyển sang nhập thủ công.`,
      });
      return c.json(
        {
          error: 'Đã hết hạn mức trích xuất AI trong tháng. Bạn vẫn có thể tiếp tục tạo báo giá bằng nhập thủ công miễn phí.',
          code: 'QUOTA_EXHAUSTED',
          manualFallbackAvailable: true,
        },
        429
      );
    }

    const extraction = adapter.extract({
      inputKind: body.inputKind,
      transcriptText: body.transcriptText,
      photoLabelText: body.photoLabelText,
      simulateFailure: body.simulateFailure ?? null,
    });

    const jobId = newId('ext');
    db.run(
      `INSERT INTO seller_extraction_jobs (
        id, tenant_id, provider_mode, input_kind, status, latency_ms, estimated_cost_vnd,
        result_json, error_code, created_by, created_at
      ) VALUES (?, ?, 'SYNTHETIC_LOCAL_ADAPTER', ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        jobId,
        res.auth.tenantId,
        body.inputKind,
        extraction.status,
        extraction.latencyMs,
        extraction.estimatedCostVnd,
        JSON.stringify(extraction),
        extraction.errorCode ?? null,
        res.auth.sellerUserId,
        now,
      ]
    );

    db.run(
      `UPDATE seller_quota_periods
       SET failed_count = failed_count + ?, estimated_cost_vnd = estimated_cost_vnd + ?, updated_at = ?
       WHERE tenant_id = ? AND period_ym = ?`,
      [extraction.ok ? 0 : 1, extraction.estimatedCostVnd, now, res.auth.tenantId, periodYm]
    );

    return c.json({
      jobId,
      ...extraction,
      note: 'Kết quả mô phỏng cục bộ (SYNTHETIC_LOCAL_ADAPTER) — không phải đo đạc ASR thực tế.',
    });
  });

  // ==========================================================================
  // 5. Quote Drafts, Deterministic Pricing, Approval & Immutable Issuance
  // ==========================================================================
  app.get('/api/seller/quotes', (c) => {
    const res = requireSellerAuth(db, c);
    if ('errorResponse' in res) return res.errorResponse;
    const rows = db.all<Record<string, unknown>>(
      `SELECT q.*,
              (SELECT COUNT(*) FROM seller_quote_issued_snapshots s WHERE s.quote_id = q.id) AS issued_versions
       FROM seller_quote_drafts q
       WHERE q.tenant_id = ?
       ORDER BY q.updated_at DESC`,
      [res.auth.tenantId]
    );
    return c.json({ quotes: rows });
  });

  app.post('/api/seller/quotes', async (c) => {
    const res = requireSellerAuth(db, c, ['SELLER_OWNER', 'SELLER_OPERATOR']);
    if ('errorResponse' in res) return res.errorResponse;
    const body = (await c.req.json().catch(() => null)) as {
      buyerLabel?: string;
      sourceMode?: string;
      shippingMode?: ShippingMode;
      shippingFeeVnd?: number | null;
      discountType?: DiscountType;
      discountValue?: number;
      depositPercent?: number;
      validityDays?: number;
      sellerNotes?: string;
      lines?: Array<{
        catalogProductId?: string | null;
        productName: string;
        originalSourcePhrase?: string | null;
        specsText?: string | null;
        quantity: number | null;
        tradingUnit: TradingUnit | null;
        unitPriceVnd: number | null;
        priceSource?: string;
        missingFields?: string[];
        ambiguousFields?: string[];
        needsSellerInput?: boolean;
        sellerConfirmed?: boolean;
        unitConflict?: boolean;
      }>;
    } | null;

    if (!body || !Array.isArray(body.lines) || body.lines.length === 0) {
      return c.json({ error: 'Báo giá cần ít nhất 1 dòng sản phẩm.' }, 400);
    }

    const allowedSourceModes = ['MANUAL', 'SYNTHETIC_VOICE', 'SYNTHETIC_PHOTO', 'SYNTHETIC_VOICE_PHOTO', 'DUPLICATED'];
    const sourceMode = body.sourceMode ?? 'MANUAL';
    if (!allowedSourceModes.includes(sourceMode)) {
      return c.json({ error: 'Nguồn tạo báo giá không hợp lệ.' }, 400);
    }

    const validityDays = body.validityDays ?? 3;
    if (!Number.isInteger(validityDays) || validityDays < 1 || validityDays > 30) {
      return c.json({ error: 'Thời hạn hiệu lực phải từ 1 đến 30 ngày.' }, 400);
    }

    const allowedPriceSources = ['SELLER_MANUAL', 'CATALOG_SUGGESTION', 'SYNTHETIC_EXTRACTION'];
    for (const l of body.lines) {
      if (l.priceSource && !allowedPriceSources.includes(l.priceSource)) {
        return c.json({ error: 'Nguồn giá sản phẩm không hợp lệ.' }, 400);
      }
      if (l.catalogProductId) {
        const ownedProd = db.get<{ id: string }>(
          `SELECT id FROM seller_catalog_products WHERE id = ? AND tenant_id = ?`,
          [l.catalogProductId, res.auth.tenantId]
        );
        if (!ownedProd) {
          return c.json({ error: 'Sản phẩm tham chiếu không thuộc danh mục của nhà vườn hiện tại.' }, 400);
        }
      }
    }

    const pricingInputLines: PricingLineInput[] = body.lines.map((l, idx) => ({
      id: `line_${idx + 1}`,
      productName: l.productName,
      quantity: l.quantity,
      tradingUnit: l.tradingUnit,
      unitPriceVnd: l.unitPriceVnd,
      needsSellerInput: l.needsSellerInput,
      ambiguousFields: l.ambiguousFields,
      missingFields: l.missingFields,
      sellerConfirmed: l.sellerConfirmed,
      unitConflict: l.unitConflict,
    }));

    const calc = calculateDeterministicQuote({
      lines: pricingInputLines,
      shippingMode: body.shippingMode ?? 'UNSPECIFIED',
      shippingFeeVnd: body.shippingFeeVnd ?? null,
      discountType: body.discountType ?? 'NONE',
      discountValue: body.discountValue ?? 0,
      depositPercent: body.depositPercent ?? 0,
    });

    if (!calc.valid) {
      return c.json({ error: calc.errors.join(' '), errors: calc.errors }, 400);
    }

    const quoteId = newId('qt');
    const quoteCode = `BG-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    const now = new Date().toISOString();

    db.transaction(() => {
      db.run(
        `INSERT INTO seller_quote_drafts (
          id, tenant_id, quote_code, buyer_label, status, source_mode,
          shipping_mode, shipping_fee_vnd, discount_type, discount_value, deposit_percent,
          validity_days, seller_notes, goods_subtotal_vnd, discount_amount_vnd, grand_total_vnd,
          has_unresolved_fields, revision, data_classification, created_by, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'SYNTHETIC_ONLY', ?, ?, ?)`,
        [
          quoteId,
          res.auth.tenantId,
          quoteCode,
          body.buyerLabel?.trim() || null,
          calc.canApprove ? 'DRAFT_PENDING_SELLER_APPROVAL' : 'NEEDS_SELLER_INPUT',
          body.sourceMode ?? 'MANUAL',
          body.shippingMode ?? 'UNSPECIFIED',
          calc.shippingFeeVnd,
          body.discountType ?? 'NONE',
          body.discountValue ?? 0,
          body.depositPercent ?? 0,
          body.validityDays ?? 3,
          body.sellerNotes?.trim() || null,
          calc.goodsSubtotalVnd,
          calc.discountAmountVnd,
          calc.grandTotalVnd,
          calc.canApprove ? 0 : 1,
          res.auth.sellerUserId,
          now,
          now,
        ]
      );

      body.lines?.forEach((l, idx) => {
        const lineCalc = calc.lines[idx];
        db.run(
          `INSERT INTO seller_quote_draft_lines (
            id, quote_id, tenant_id, line_order, catalog_product_id, product_name,
            original_source_phrase, specs_text, quantity, trading_unit, unit_price_vnd,
            line_subtotal_vnd, price_source, missing_fields_json, ambiguous_fields_json,
            needs_seller_input, seller_confirmed, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            newId('ql'),
            quoteId,
            res.auth.tenantId,
            idx + 1,
            l.catalogProductId ?? null,
            l.productName.trim(),
            l.originalSourcePhrase ?? null,
            l.specsText ?? null,
            l.quantity,
            l.tradingUnit,
            l.unitPriceVnd,
            lineCalc?.lineSubtotalVnd ?? null,
            l.priceSource ?? 'SELLER_MANUAL',
            JSON.stringify(l.missingFields ?? []),
            JSON.stringify(l.ambiguousFields ?? []),
            lineCalc?.needsSellerInput ? 1 : 0,
            l.sellerConfirmed ? 1 : 0,
            now,
            now,
          ]
        );
      });
    });

    recordOperationalEvent(db, {
      entityType: 'SELLER_QUOTE',
      entityId: quoteId,
      action: 'quote.draft_created',
      actorId: res.auth.sellerUserId,
      actorRole: null,
      summary: `Tạo bản nháp báo giá ${quoteCode} (SYNTHETIC_ONLY)`,
    });

    return c.json({ id: quoteId, quoteCode, revision: 1, pricing: calc }, 201);
  });

  app.get('/api/seller/quotes/:id', (c) => {
    const res = requireSellerAuth(db, c);
    if ('errorResponse' in res) return res.errorResponse;
    const id = c.req.param('id');
    const quote = db.get<Record<string, unknown>>(
      `SELECT * FROM seller_quote_drafts WHERE id = ? AND tenant_id = ?`,
      [id, res.auth.tenantId]
    );
    if (!quote) {
      return c.json({ error: 'Không tìm thấy báo giá.' }, 404);
    }
    const lines = db.all<Record<string, unknown>>(
      `SELECT * FROM seller_quote_draft_lines WHERE quote_id = ? AND tenant_id = ? ORDER BY line_order ASC`,
      [id, res.auth.tenantId]
    );
    const snapshots = db.all<Record<string, unknown>>(
      `SELECT id, version, snapshot_sha256, goods_subtotal_vnd, grand_total_vnd, approved_at, expires_at, revoked_at
       FROM seller_quote_issued_snapshots WHERE quote_id = ? AND tenant_id = ? ORDER BY version DESC`,
      [id, res.auth.tenantId]
    );
    return c.json({ quote, lines, snapshots });
  });

  app.patch('/api/seller/quotes/:id', async (c) => {
    const res = requireSellerAuth(db, c, ['SELLER_OWNER', 'SELLER_OPERATOR']);
    if ('errorResponse' in res) return res.errorResponse;
    const id = c.req.param('id');
    const existing = db.get<{ id: string; status: string; revision: number }>(
      `SELECT id, status, revision FROM seller_quote_drafts WHERE id = ? AND tenant_id = ?`,
      [id, res.auth.tenantId]
    );
    if (!existing) {
      return c.json({ error: 'Không tìm thấy báo giá.' }, 404);
    }
    // S08: Issued snapshot mutation rejected
    if (existing.status === 'ISSUED' || existing.status === 'APPROVED') {
      return c.json(
        {
          error: 'Báo giá đã duyệt/phát hành là bất biến. Vui lòng nhân bản để tạo phiên bản mới.',
          code: 'IMMUTABLE_SNAPSHOT',
        },
        409
      );
    }

    const body = (await c.req.json().catch(() => null)) as {
      expectedRevision?: number;
      shippingMode?: ShippingMode;
      shippingFeeVnd?: number | null;
      discountType?: DiscountType;
      discountValue?: number;
      depositPercent?: number;
      sellerNotes?: string;
      lines?: Array<{
        productName: string;
        quantity: number | null;
        tradingUnit: TradingUnit | null;
        unitPriceVnd: number | null;
        specsText?: string | null;
        sellerConfirmed?: boolean;
      }>;
    } | null;

    if (!body || !Array.isArray(body.lines) || body.lines.length === 0) {
      return c.json({ error: 'Thiếu danh sách dòng sản phẩm.' }, 400);
    }

    // S12: Stale draft revision rejected
    if (body.expectedRevision !== undefined && body.expectedRevision !== existing.revision) {
      return c.json(
        { error: 'Bản nháp đã bị thay đổi bởi thao tác khác (stale revision). Vui lòng tải lại.', code: 'STALE_REVISION' },
        409
      );
    }

    const calc = calculateDeterministicQuote({
      lines: body.lines.map((l, i) => ({
        id: `l_${i}`,
        productName: l.productName,
        quantity: l.quantity,
        tradingUnit: l.tradingUnit,
        unitPriceVnd: l.unitPriceVnd,
        sellerConfirmed: l.sellerConfirmed ?? true,
      })),
      shippingMode: body.shippingMode ?? 'UNSPECIFIED',
      shippingFeeVnd: body.shippingFeeVnd ?? null,
      discountType: body.discountType ?? 'NONE',
      discountValue: body.discountValue ?? 0,
      depositPercent: body.depositPercent ?? 0,
    });

    if (!calc.valid) {
      return c.json({ error: calc.errors.join(' '), errors: calc.errors }, 400);
    }

    const now = new Date().toISOString();
    const nextRevision = existing.revision + 1;

    db.transaction(() => {
      db.run(
        `UPDATE seller_quote_drafts
         SET status = ?, shipping_mode = ?, shipping_fee_vnd = ?, discount_type = ?, discount_value = ?,
             deposit_percent = ?, seller_notes = COALESCE(?, seller_notes),
             goods_subtotal_vnd = ?, discount_amount_vnd = ?, grand_total_vnd = ?,
             has_unresolved_fields = ?, revision = ?, updated_at = ?
         WHERE id = ? AND tenant_id = ?`,
        [
          calc.canApprove ? 'READY_FOR_APPROVAL' : 'NEEDS_SELLER_INPUT',
          body.shippingMode ?? 'UNSPECIFIED',
          calc.shippingFeeVnd,
          body.discountType ?? 'NONE',
          body.discountValue ?? 0,
          body.depositPercent ?? 0,
          body.sellerNotes ?? null,
          calc.goodsSubtotalVnd,
          calc.discountAmountVnd,
          calc.grandTotalVnd,
          calc.canApprove ? 0 : 1,
          nextRevision,
          now,
          id,
          res.auth.tenantId,
        ]
      );

      db.run(`DELETE FROM seller_quote_draft_lines WHERE quote_id = ? AND tenant_id = ?`, [
        id,
        res.auth.tenantId,
      ]);

      body.lines?.forEach((l, idx) => {
        const lineCalc = calc.lines[idx];
        db.run(
          `INSERT INTO seller_quote_draft_lines (
            id, quote_id, tenant_id, line_order, product_name, specs_text,
            quantity, trading_unit, unit_price_vnd, line_subtotal_vnd,
            price_source, needs_seller_input, seller_confirmed, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'SELLER_MANUAL', ?, ?, ?, ?)`,
          [
            newId('ql'),
            id,
            res.auth.tenantId,
            idx + 1,
            l.productName.trim(),
            l.specsText ?? null,
            l.quantity,
            l.tradingUnit,
            l.unitPriceVnd,
            lineCalc?.lineSubtotalVnd ?? null,
            lineCalc?.needsSellerInput ? 1 : 0,
            l.sellerConfirmed ? 1 : 0,
            now,
            now,
          ]
        );
      });
    });

    return c.json({ ok: true, id, revision: nextRevision, pricing: calc });
  });

  // Explicit Seller Approval & Immutable Snapshot Issuance (Idempotent + Revision-Checked)
  app.post('/api/seller/quotes/:id/approve', async (c) => {
    const res = requireSellerAuth(db, c, ['SELLER_OWNER', 'SELLER_OPERATOR']);
    if ('errorResponse' in res) return res.errorResponse;
    const id = c.req.param('id');
    const body = (await c.req.json().catch(() => null)) as {
      expectedRevision?: number;
      idempotencyKey?: string;
    } | null;

    const rawIdemKey = body?.idempotencyKey?.trim() || c.req.header('idempotency-key')?.trim() || null;
    const idemKey = rawIdemKey ? `${res.auth.tenantId}:${rawIdemKey}` : null;

    // S11: Duplicate issuance returns existing effective record
    if (idemKey) {
      const existingSnap = db.get<{
        id: string;
        version: number;
        snapshot_sha256: string;
        expires_at: string;
      }>(
        `SELECT id, version, snapshot_sha256, expires_at
         FROM seller_quote_issued_snapshots WHERE idempotency_key = ? AND tenant_id = ?`,
        [idemKey, res.auth.tenantId]
      );
      if (existingSnap) {
        return c.json({
          ok: true,
          idempotentReplay: true,
          snapshotId: existingSnap.id,
          version: existingSnap.version,
          snapshotSha256: existingSnap.snapshot_sha256,
          expiresAt: existingSnap.expires_at,
        });
      }
    }

    const quote = db.get<{
      id: string;
      quote_code: string;
      status: string;
      revision: number;
      shipping_mode: ShippingMode;
      shipping_fee_vnd: number | null;
      discount_type: DiscountType;
      discount_value: number;
      deposit_percent: number;
      validity_days: number;
    }>(
      `SELECT id, quote_code, status, revision, shipping_mode, shipping_fee_vnd,
              discount_type, discount_value, deposit_percent, validity_days
       FROM seller_quote_drafts WHERE id = ? AND tenant_id = ?`,
      [id, res.auth.tenantId]
    );

    if (!quote) return c.json({ error: 'Không tìm thấy báo giá.' }, 404);

    if (body?.expectedRevision !== undefined && body.expectedRevision !== quote.revision) {
      return c.json(
        { error: 'Bản nháp đã thay đổi trước khi duyệt. Vui lòng kiểm tra lại.', code: 'STALE_REVISION' },
        409
      );
    }

    const lines = db.all<{
      id: string;
      product_name: string;
      quantity: number | null;
      trading_unit: TradingUnit | null;
      unit_price_vnd: number | null;
      needs_seller_input: number;
      seller_confirmed: number;
    }>(
      `SELECT id, product_name, quantity, trading_unit, unit_price_vnd, needs_seller_input, seller_confirmed
       FROM seller_quote_draft_lines WHERE quote_id = ? AND tenant_id = ? ORDER BY line_order ASC`,
      [id, res.auth.tenantId]
    );

    const calc = calculateDeterministicQuote({
      lines: lines.map((l) => ({
        id: l.id,
        productName: l.product_name,
        quantity: l.quantity,
        tradingUnit: l.trading_unit,
        unitPriceVnd: l.unit_price_vnd,
        needsSellerInput: l.needs_seller_input === 1,
        sellerConfirmed: l.seller_confirmed === 1,
      })),
      shippingMode: quote.shipping_mode,
      shippingFeeVnd: quote.shipping_fee_vnd,
      discountType: quote.discount_type,
      discountValue: quote.discount_value,
      depositPercent: quote.deposit_percent,
    });

    // S07: Reject approval without critical fields
    if (!calc.canApprove || calc.goodsSubtotalVnd === null || calc.grandTotalVnd === null) {
      return c.json(
        {
          error: 'Báo giá còn thiếu thông tin quan trọng (số lượng, đơn vị hoặc đơn giá chưa xác nhận).',
          code: 'CRITICAL_FIELDS_INCOMPLETE',
          errors: calc.errors,
        },
        400
      );
    }

    const tenant = db.get<{ business_name: string; area: string }>(
      `SELECT business_name, area FROM seller_tenants WHERE id = ?`,
      [res.auth.tenantId]
    );
    const beneficiary = db.get<{
      bank_code: string;
      bank_name: string;
      account_number_masked: string;
      account_holder: string;
      mode: string;
      version: number;
    }>(
      `SELECT bank_code, bank_name, account_number_masked, account_holder, mode, version
       FROM seller_beneficiary_profiles WHERE tenant_id = ?`,
      [res.auth.tenantId]
    );

    const now = new Date().toISOString();
    const expiresAt = new Date(
      Date.now() + quote.validity_days * 24 * 60 * 60 * 1000
    ).toISOString();

    const maxVer = db.get<{ v: number | null }>(
      `SELECT MAX(version) AS v FROM seller_quote_issued_snapshots WHERE quote_id = ? AND tenant_id = ?`,
      [id, res.auth.tenantId]
    );
    const nextVersion = (maxVer?.v ?? 0) + 1;

    const snapshotPayload: QuoteSnapshotForPdf = {
      quoteCode: quote.quote_code,
      businessName: tenant?.business_name ?? 'Nhà vườn Sa Đéc (Synthetic)',
      area: tenant?.area ?? 'Sa Đéc, Đồng Tháp',
      issuedAt: now,
      expiresAt,
      version: nextVersion,
      lines: lines.map((l, i) => ({
        productName: l.product_name,
        quantity: l.quantity as number,
        tradingUnit: l.trading_unit as TradingUnit,
        unitPriceVnd: l.unit_price_vnd as number,
        lineSubtotalVnd: calc.lines[i]?.lineSubtotalVnd as number,
      })),
      goodsSubtotalVnd: calc.goodsSubtotalVnd,
      discountAmountVnd: calc.discountAmountVnd,
      shippingFeeVnd: calc.shippingFeeVnd,
      grandTotalVnd: calc.grandTotalVnd,
      beneficiaryMode: beneficiary?.mode ?? 'SYNTHETIC_NON_PAYABLE',
      beneficiaryLabel: `${beneficiary?.bank_name ?? 'Mô phỏng'} — ${beneficiary?.account_number_masked ?? '0000-SYNTHETIC'}`,
    };

    const snapshotJson = JSON.stringify(snapshotPayload);
    const snapshotSha256 = crypto.createHash('sha256').update(snapshotJson).digest('hex');
    const snapshotId = newId('qsnap');
    const rawAccessToken = crypto.randomBytes(24).toString('base64url');
    const accessTokenHash = hashToken(rawAccessToken);

    db.transaction(() => {
      db.run(
        `INSERT INTO seller_quote_issued_snapshots (
          id, quote_id, tenant_id, version, snapshot_json, snapshot_sha256,
          goods_subtotal_vnd, grand_total_vnd, beneficiary_snapshot_json,
          approved_by, approved_at, expires_at, idempotency_key
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          snapshotId,
          id,
          res.auth.tenantId,
          nextVersion,
          snapshotJson,
          snapshotSha256,
          calc.goodsSubtotalVnd,
          calc.grandTotalVnd,
          JSON.stringify(beneficiary ?? { mode: 'SYNTHETIC_NON_PAYABLE' }),
          res.auth.sellerUserId,
          now,
          expiresAt,
          idemKey,
        ]
      );

      db.run(
        `INSERT INTO seller_quote_access_tokens (
          id, snapshot_id, tenant_id, token_hash, token_preview, expires_at, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          newId('qtok'),
          snapshotId,
          res.auth.tenantId,
          accessTokenHash,
          `${rawAccessToken.slice(0, 6)}...`,
          expiresAt,
          now,
        ]
      );

      db.run(
        `UPDATE seller_quote_drafts SET status = 'ISSUED', updated_at = ? WHERE id = ? AND tenant_id = ?`,
        [now, id, res.auth.tenantId]
      );
    });

    recordOperationalEvent(db, {
      entityType: 'SELLER_QUOTE',
      entityId: id,
      action: 'quote.issued',
      actorId: res.auth.sellerUserId,
      actorRole: null,
      summary: `Phát hành báo giá bất biến ${quote.quote_code} v${nextVersion} (SYNTHETIC_ONLY — không tính vào doanh thu thật).`,
    });

    return c.json(
      {
        ok: true,
        snapshotId,
        version: nextVersion,
        snapshotSha256,
        shareToken: rawAccessToken,
        shareUrl: `/q/${rawAccessToken}`,
        pdfUrl: `/api/public/q/${rawAccessToken}/pdf`,
        expiresAt,
      },
      201
    );
  });

  // Revoke issued quote link
  app.post('/api/seller/quotes/:id/revoke', (c) => {
    const res = requireSellerAuth(db, c, ['SELLER_OWNER', 'SELLER_OPERATOR']);
    if ('errorResponse' in res) return res.errorResponse;
    const id = c.req.param('id');
    const now = new Date().toISOString();

    const quote = db.get<{ id: string }>(
      `SELECT id FROM seller_quote_drafts WHERE id = ? AND tenant_id = ?`,
      [id, res.auth.tenantId]
    );
    if (!quote) return c.json({ error: 'Không tìm thấy báo giá.' }, 404);

    db.transaction(() => {
      db.run(
        `UPDATE seller_quote_drafts SET status = 'REVOKED', updated_at = ? WHERE id = ? AND tenant_id = ?`,
        [now, id, res.auth.tenantId]
      );
      db.run(
        `UPDATE seller_quote_issued_snapshots SET revoked_at = ?, revoked_reason = 'SELLER_REVOKED'
         WHERE quote_id = ? AND tenant_id = ? AND revoked_at IS NULL`,
        [now, id, res.auth.tenantId]
      );
      db.run(
        `UPDATE seller_quote_access_tokens SET revoked_at = ?
         WHERE tenant_id = ? AND snapshot_id IN (SELECT id FROM seller_quote_issued_snapshots WHERE quote_id = ?)`,
        [now, res.auth.tenantId, id]
      );
    });

    return c.json({ ok: true, id, status: 'REVOKED' });
  });

  // Duplicate quote into a new draft (requires re-review of price/availability)
  app.post('/api/seller/quotes/:id/duplicate', (c) => {
    const res = requireSellerAuth(db, c, ['SELLER_OWNER', 'SELLER_OPERATOR']);
    if ('errorResponse' in res) return res.errorResponse;
    const id = c.req.param('id');
    const orig = db.get<{
      buyer_label: string | null;
      shipping_mode: string;
      shipping_fee_vnd: number | null;
      discount_type: string;
      discount_value: number;
      deposit_percent: number;
      validity_days: number;
      seller_notes: string | null;
      goods_subtotal_vnd: number | null;
      discount_amount_vnd: number;
      grand_total_vnd: number | null;
    }>(
      `SELECT buyer_label, shipping_mode, shipping_fee_vnd, discount_type, discount_value,
              deposit_percent, validity_days, seller_notes, goods_subtotal_vnd,
              discount_amount_vnd, grand_total_vnd
       FROM seller_quote_drafts WHERE id = ? AND tenant_id = ?`,
      [id, res.auth.tenantId]
    );
    if (!orig) return c.json({ error: 'Không tìm thấy báo giá gốc.' }, 404);
    const origLines = db.all<{
      line_order: number;
      catalog_product_id: string | null;
      product_name: string;
      specs_text: string | null;
      quantity: number | null;
      trading_unit: string | null;
      unit_price_vnd: number | null;
      line_subtotal_vnd: number | null;
    }>(
      `SELECT line_order, catalog_product_id, product_name, specs_text, quantity,
              trading_unit, unit_price_vnd, line_subtotal_vnd
       FROM seller_quote_draft_lines WHERE quote_id = ? AND tenant_id = ? ORDER BY line_order ASC`,
      [id, res.auth.tenantId]
    );

    const newQuoteId = newId('qt');
    const newCode = `BG-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    const now = new Date().toISOString();

    db.transaction(() => {
      db.run(
        `INSERT INTO seller_quote_drafts (
          id, tenant_id, quote_code, buyer_label, status, source_mode, duplicated_from_quote_id,
          shipping_mode, shipping_fee_vnd, discount_type, discount_value, deposit_percent,
          validity_days, seller_notes, goods_subtotal_vnd, discount_amount_vnd, grand_total_vnd,
          has_unresolved_fields, revision, data_classification, created_by, created_at, updated_at
        ) VALUES (?, ?, ?, ?, 'DRAFT_PENDING_SELLER_APPROVAL', 'DUPLICATED', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, 'SYNTHETIC_ONLY', ?, ?, ?)`,
        [
          newQuoteId,
          res.auth.tenantId,
          newCode,
          orig.buyer_label ?? null,
          id,
          orig.shipping_mode ?? 'UNSPECIFIED',
          orig.shipping_fee_vnd ?? null,
          orig.discount_type ?? 'NONE',
          orig.discount_value ?? 0,
          orig.deposit_percent ?? 0,
          orig.validity_days ?? 3,
          orig.seller_notes ?? null,
          orig.goods_subtotal_vnd ?? null,
          orig.discount_amount_vnd ?? 0,
          orig.grand_total_vnd ?? null,
          res.auth.sellerUserId,
          now,
          now,
        ]
      );
      for (const l of origLines) {
        db.run(
          `INSERT INTO seller_quote_draft_lines (
            id, quote_id, tenant_id, line_order, catalog_product_id, product_name,
            specs_text, quantity, trading_unit, unit_price_vnd, line_subtotal_vnd,
            price_source, needs_seller_input, seller_confirmed, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'SELLER_MANUAL', 1, 0, ?, ?)`,
          [
            newId('ql'),
            newQuoteId,
            res.auth.tenantId,
            l.line_order,
            l.catalog_product_id ?? null,
            l.product_name,
            l.specs_text ?? null,
            l.quantity ?? null,
            l.trading_unit ?? null,
            l.unit_price_vnd ?? null,
            l.line_subtotal_vnd ?? null,
            now,
            now,
          ]
        );
      }
    });

    return c.json({ ok: true, id: newQuoteId, quoteCode: newCode, requiresReconfirmation: true }, 201);
  });

  // Manual Zalo Share Event Tracking (S23: copy != verified sent)
  app.post('/api/seller/quotes/:id/activity', async (c) => {
    const res = requireSellerAuth(db, c, ['SELLER_OWNER', 'SELLER_OPERATOR']);
    if ('errorResponse' in res) return res.errorResponse;
    const id = c.req.param('id');
    const body = (await c.req.json().catch(() => null)) as {
      eventType?: 'LINK_COPIED' | 'SHARE_SHEET_OPENED' | 'SELLER_REPORTED_SENT' | 'PDF_DOWNLOADED';
    } | null;
    if (!body?.eventType || !['LINK_COPIED', 'SHARE_SHEET_OPENED', 'SELLER_REPORTED_SENT', 'PDF_DOWNLOADED'].includes(body.eventType)) {
      return c.json({ error: 'Loại sự kiện chia sẻ không hợp lệ.' }, 400);
    }
    const quote = db.get<{ id: string }>(
      `SELECT id FROM seller_quote_drafts WHERE id = ? AND tenant_id = ?`,
      [id, res.auth.tenantId]
    );
    if (!quote) return c.json({ error: 'Không tìm thấy báo giá.' }, 404);

    const actId = newId('qact');
    db.run(
      `INSERT INTO seller_quote_activity (id, tenant_id, quote_id, event_type, actor_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [actId, res.auth.tenantId, id, body.eventType, res.auth.sellerUserId, new Date().toISOString()]
    );

    return c.json({
      ok: true,
      id: actId,
      eventType: body.eventType,
      countsAsVerifiedSent: false, // S23: copy/share-sheet/reported-sent never auto-counts as VERIFIED_SENT
      countsTowardG3: false,
    }, 201);
  });

  // ==========================================================================
  // 6. Public Buyer Quotation Link (/api/public/q/:token & /pdf)
  // ==========================================================================
  app.get('/api/public/q/:token', (c) => {
    const rawToken = c.req.param('token');
    const tokenHash = hashToken(rawToken);

    // S06: Explicitly reject/ignore any beneficiary URL query overrides
    if (c.req.query('bank_account') || c.req.query('acc') || c.req.query('beneficiary')) {
      return c.json({ error: 'Không chấp nhận ghi đè thông tin thụ hưởng qua URL.' }, 400);
    }

    const row = db.get<{
      snapshot_id: string;
      snapshot_json: string;
      snapshot_sha256: string;
      expires_at: string;
      revoked_at: string | null;
      snap_revoked_at: string | null;
    }>(
      `SELECT t.snapshot_id, s.snapshot_json, s.snapshot_sha256,
              t.expires_at, t.revoked_at, s.revoked_at AS snap_revoked_at
       FROM seller_quote_access_tokens t
       JOIN seller_quote_issued_snapshots s ON s.id = t.snapshot_id
       WHERE t.token_hash = ?`,
      [tokenHash]
    );

    if (!row) {
      return c.json({ error: 'Liên kết báo giá không tồn tại.' }, 404);
    }
    if (row.revoked_at || row.snap_revoked_at) {
      return c.json({ error: 'Báo giá này đã bị nhà vườn thu hồi.', code: 'QUOTE_REVOKED' }, 410);
    }
    if (new Date(row.expires_at).getTime() <= Date.now()) {
      return c.json({ error: 'Báo giá này đã hết hiệu lực.', code: 'QUOTE_EXPIRED' }, 410);
    }

    c.header('X-Robots-Tag', 'noindex, nofollow');
    c.header('Cache-Control', 'no-store, private');

    return c.json({
      snapshot: JSON.parse(row.snapshot_json),
      snapshotSha256: row.snapshot_sha256,
      vietQrMode: 'SYNTHETIC_NON_PAYABLE',
      notice: 'Bản báo giá mô phỏng (SYNTHETIC) — mã VietQR không dùng để chuyển khoản thật.',
    });
  });

  app.get('/api/public/q/:token/pdf', (c) => {
    const rawToken = c.req.param('token');
    const tokenHash = hashToken(rawToken);
    const row = db.get<{
      snapshot_json: string;
      expires_at: string;
      revoked_at: string | null;
      snap_revoked_at: string | null;
    }>(
      `SELECT s.snapshot_json, t.expires_at, t.revoked_at, s.revoked_at AS snap_revoked_at
       FROM seller_quote_access_tokens t
       JOIN seller_quote_issued_snapshots s ON s.id = t.snapshot_id
       WHERE t.token_hash = ?`,
      [tokenHash]
    );

    if (!row) return c.json({ error: 'Không tìm thấy báo giá.' }, 404);
    if (row.revoked_at || row.snap_revoked_at) {
      return c.json({ error: 'Báo giá đã bị thu hồi.' }, 410);
    }
    if (new Date(row.expires_at).getTime() <= Date.now()) {
      return c.json({ error: 'Báo giá đã hết hiệu lực.' }, 410);
    }

    const snapshot = JSON.parse(row.snapshot_json) as QuoteSnapshotForPdf;
    const pdfBytes = generateQuotePdfBytes(snapshot);

    c.header('Content-Type', 'application/pdf');
    c.header('Content-Disposition', `inline; filename="${snapshot.quoteCode}.pdf"`);
    c.header('X-Robots-Tag', 'noindex, nofollow');
    c.header('Cache-Control', 'no-store, private');
    return c.body(pdfBytes as unknown as ArrayBuffer);
  });

  // ==========================================================================
  // 7. Beneficiary Settings (SELLER_OWNER only, Synthetic Non-Payable Lock)
  // ==========================================================================
  app.get('/api/seller/settings/payment', (c) => {
    const res = requireSellerAuth(db, c);
    if ('errorResponse' in res) return res.errorResponse;
    const profile = db.get<Record<string, unknown>>(
      `SELECT * FROM seller_beneficiary_profiles WHERE tenant_id = ?`,
      [res.auth.tenantId]
    );
    return c.json({ beneficiary: profile });
  });

  app.patch('/api/seller/settings/payment', async (c) => {
    // S05: Only SELLER_OWNER may update beneficiary profile
    const res = requireSellerAuth(db, c, ['SELLER_OWNER']);
    if ('errorResponse' in res) return res.errorResponse;
    const body = (await c.req.json().catch(() => null)) as {
      accountHolder?: string;
      mode?: string;
    } | null;

    // S21: Block real beneficiary activation without authorization
    if (body?.mode && body.mode !== 'SYNTHETIC_NON_PAYABLE' && body.mode !== 'DISABLED') {
      return c.json(
        {
          error: 'Kích hoạt tài khoản thụ hưởng VietQR thật đang ở trạng thái HOLD.',
          code: 'REAL_BENEFICIARY_HOLD',
        },
        403
      );
    }

    const now = new Date().toISOString();
    db.run(
      `UPDATE seller_beneficiary_profiles
       SET account_holder = COALESCE(?, account_holder),
           mode = COALESCE(?, mode),
           version = version + 1,
           updated_by = ?,
           updated_at = ?
       WHERE tenant_id = ?`,
      [body?.accountHolder?.trim() || null, body?.mode ?? null, res.auth.sellerUserId, now, res.auth.tenantId]
    );

    return c.json({ ok: true, mode: body?.mode ?? 'SYNTHETIC_NON_PAYABLE' });
  });

  // ==========================================================================
  // 8. Usage Quota & Product Feedback (Sanitized Orca Candidate)
  // ==========================================================================
  app.get('/api/seller/usage', (c) => {
    const res = requireSellerAuth(db, c);
    if ('errorResponse' in res) return res.errorResponse;
    const periodYm = new Date().toISOString().slice(0, 7);
    const quota = db.get<Record<string, unknown>>(
      `SELECT * FROM seller_quota_periods WHERE tenant_id = ? AND period_ym = ?`,
      [res.auth.tenantId, periodYm]
    );
    return c.json({ periodYm, quota, aiCostCeilingVnd: 1000 });
  });

  app.post('/api/seller/feedback', async (c) => {
    const res = requireSellerAuth(db, c);
    if ('errorResponse' in res) return res.errorResponse;
    const body = (await c.req.json().catch(() => null)) as {
      category?: string;
      description?: string;
      quoteId?: string;
    } | null;
    if (!body?.category || !body?.description?.trim()) {
      return c.json({ error: 'Thiếu phân loại hoặc mô tả phản hồi.' }, 400);
    }
    const san = sanitizeForEngineeringTask(body.description);
    const id = newId('sfb');
    const candidate = {
      taskId: `ENG-${id}`,
      category: body.category,
      sanitizedProblem: san.sanitized,
      hadPiiRedacted: san.hadPii,
      hadInjectionStripped: san.hadInjectionAttempt,
      lane: 'LANE_A_LOCAL_FIX',
      orcaDispatchStatus: 'ORCA_AUTO_DISPATCH_UNVERIFIED',
    };
    const nowIso = new Date().toISOString();
    db.run(
      `INSERT INTO seller_product_feedback (
        id, tenant_id, quote_id, category, sanitized_summary, orca_candidate_json,
        orca_dispatch_status, created_by, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, 'ORCA_AUTO_DISPATCH_UNVERIFIED', ?, ?)`,
      [
        id,
        res.auth.tenantId,
        body.quoteId ?? null,
        body.category,
        san.sanitized,
        JSON.stringify(candidate),
        res.auth.sellerUserId,
        nowIso,
      ]
    );
    const engTaskId = newId('etk');
    db.run(
      `INSERT INTO engineering_tasks (
        id, task_code, lane, sanitized_problem, scope_reference, severity, priority,
        expected_behavior, acceptance_criteria, affected_module, approval_status,
        delivery_status, correlation_id, created_at, updated_at
      ) VALUES (?, ?, 'LANE_A_ADMIN_MAINTENANCE', ?, 'SC03_LANE1_SYNTHETIC', 'MEDIUM', 'P2',
        'Xử lý phản hồi sản phẩm đã khử PII trong phạm vi cục bộ.',
        'Có bài test hồi quy xác nhận lỗi đã được khắc phục.',
        'seller-os', 'PENDING', 'PROPOSED', ?, ?, ?)`,
      [engTaskId, candidate.taskId, san.sanitized, id, nowIso, nowIso]
    );
    return c.json({ ok: true, id, engineeringTaskId: engTaskId, candidate }, 201);
  });

  // ==========================================================================
  // 9. Admin OS Aggregate Seller Metrics (No raw private tenant catalog/quotes)
  // ==========================================================================
  app.get('/api/admin/seller-ops', (c) => {
    const user = c.get('user') as { role?: string } | undefined;
    if (!user || !['FOUNDER', 'AUDITOR'].includes(user.role ?? '')) {
      return c.json({ error: 'Chỉ Founder hoặc Auditor được xem tổng hợp vận hành Seller OS.' }, 403);
    }
    const tenants = db.get<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM seller_tenants`)?.cnt ?? 0;
    const quotesIssued =
      db.get<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM seller_quote_issued_snapshots`)?.cnt ?? 0;
    const extractions =
      db.get<{ cnt: number; failed: number; avg_ms: number | null }>(
        `SELECT COUNT(*) AS cnt,
                SUM(CASE WHEN status != 'COMPLETED' THEN 1 ELSE 0 END) AS failed,
                AVG(latency_ms) AS avg_ms
         FROM seller_extraction_jobs`
      ) ?? { cnt: 0, failed: 0, avg_ms: 0 };

    return c.json({
      dataClassification: 'SYNTHETIC_ONLY',
      tenantsCount: tenants,
      syntheticQuotesIssued: quotesIssued,
      extractionJobs: extractions.cnt,
      extractionFailures: extractions.failed ?? 0,
      avgExtractionLatencyMs: Math.round(extractions.avg_ms ?? 0),
      actualGateImpact: { g1ActualInterviews: 0, g2ActualSamples: 0, g3ActualSent: 0, actualRevenueVnd: 0 },
    });
  });
}
