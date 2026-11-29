import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { newId, signHmac } from './security.js';

export interface OrcaCapabilityReport {
  cliAvailable: boolean;
  cliVersion: string | null;
  nativeDispatchSupported: boolean;
  adapterMode: 'LOCAL_MOCK_ADAPTER';
  realDispatchStatus: 'ORCA_AUTO_DISPATCH_UNVERIFIED';
  blocker: string;
}

export interface SanitizedTaskBundle {
  schemaVersion: '1.0';
  taskId: string;
  taskCode: string;
  correlationId: string;
  lane: string;
  sanitizedProblem: string;
  expectedBehavior: string;
  acceptanceCriteria: string;
  affectedModule: string;
  allowedFiles: string[];
  requiredTests: string[];
  rollbackRequirement: string;
  timestamp: string;
  version: number;
}

export interface OrcaDispatchResult {
  jobId: string;
  adapterMode: 'LOCAL_MOCK_ADAPTER';
  realDispatchStatus: 'ORCA_AUTO_DISPATCH_UNVERIFIED';
  bundlePath: string;
  acknowledgedAt: string;
  signature: string;
}

export function probeOrcaCapabilities(): OrcaCapabilityReport {
  let cliVersion: string | null = null;
  try {
    cliVersion = execFileSync('orca', ['--version'], {
      encoding: 'utf8',
      timeout: 3000,
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    cliVersion = null;
  }

  return {
    cliAvailable: cliVersion !== null,
    cliVersion,
    nativeDispatchSupported: false,
    adapterMode: 'LOCAL_MOCK_ADAPTER',
    realDispatchStatus: 'ORCA_AUTO_DISPATCH_UNVERIFIED',
    blocker:
      'Orca CLI v' +
      (cliVersion ?? 'unknown') +
      ' exposes runtime/session/reference/artifact commands but does not expose an authorized autonomous task-dispatch/callback daemon API in this local workspace. Using sanitized local mock adapter + machine-readable handoff bundle.',
  };
}

export function dispatchToLocalMockAdapter(
  bundle: SanitizedTaskBundle,
  handoffDir: string,
  callbackSecret: string
): OrcaDispatchResult {
  fs.mkdirSync(handoffDir, { recursive: true });
  const jobId = newId('orca_mock_job');
  const bundlePath = path.join(handoffDir, `${bundle.taskCode}-${jobId}.json`);
  const payload = JSON.stringify(bundle, null, 2);
  fs.writeFileSync(bundlePath, payload, 'utf8');
  const signature = signHmac(payload, callbackSecret);

  return {
    jobId,
    adapterMode: 'LOCAL_MOCK_ADAPTER',
    realDispatchStatus: 'ORCA_AUTO_DISPATCH_UNVERIFIED',
    bundlePath,
    acknowledgedAt: new Date().toISOString(),
    signature,
  };
}
