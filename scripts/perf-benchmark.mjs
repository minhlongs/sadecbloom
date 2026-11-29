import { performance } from 'node:perf_hooks';

const API_BASE = process.env.SADECBLOOM_API_URL ?? 'http://127.0.0.1:4101';
const RUNS = Number(process.env.PERF_RUNS ?? 20);
if (!Number.isInteger(RUNS) || RUNS < 1 || RUNS > 500) {
  process.stderr.write(`ERROR: PERF_RUNS must be an integer between 1 and 500 (got: ${process.env.PERF_RUNS}).\n`);
  process.exit(1);
}

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return Number(sorted[idx].toFixed(2));
}

async function bench(label, url) {
  const times = [];
  let failures = 0;
  for (let i = 0; i < RUNS; i++) {
    const t0 = performance.now();
    try {
      const res = await fetch(url);
      if (!res.ok) failures++;
    } catch {
      failures++;
    }
    times.push(performance.now() - t0);
  }
  times.sort((a, b) => a - b);
  return {
    label,
    runs: RUNS,
    failures,
    p50Ms: percentile(times, 50),
    p95Ms: percentile(times, 95),
    maxMs: Number((times[times.length - 1] ?? 0).toFixed(2)),
  };
}

const results = [
  await bench('GET /api/health', `${API_BASE}/api/health`),
  await bench('GET /api/version', `${API_BASE}/api/version`),
  await bench('GET /sitemap.xml', `${API_BASE}/sitemap.xml`),
];

process.stdout.write(
  `${JSON.stringify(
    {
      scope: 'LOCAL_SYNTHETIC_BENCHMARK',
      note: 'Local loopback latency only — does not substitute for 4G field latency at Sa Dec nurseries.',
      measuredAt: new Date().toISOString(),
      results,
    },
    null,
    2
  )}\n`
);

if (results.some((r) => r.failures > 0)) {
  process.exit(1);
}
