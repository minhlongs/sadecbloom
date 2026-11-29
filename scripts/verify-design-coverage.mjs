import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const root = process.cwd();
const appSrc = fs.readFileSync(path.join(root, 'apps/web/src/App.tsx'), 'utf8');
const sellerSrc = fs.readFileSync(path.join(root, 'apps/web/src/pages/SellerApp.tsx'), 'utf8');

const appRoutes = [...appSrc.matchAll(/path="([^"]+)"/g)]
  .map((m) => m[1])
  .filter((r) => r !== '*' && r !== '/*' && r !== '/seller/*');

const sellerRoutes = [...sellerSrc.matchAll(/<Route\s+path="([^"]+)"\s+element=\{([^}]+)\}/g)]
  .filter((m) => m[1] !== '*' && !m[2].includes('<Navigate'))
  .map((m) => `/seller/${m[1].replace(/^\/+/, '')}`);

const actualRoutes = [...new Set([...appRoutes, ...sellerRoutes])];

const covPath = path.join(root, 'design/stitch/sadecbloom-v4/design-coverage-matrix.json');
const manifestPath = path.join(root, 'design/stitch/sadecbloom-v4/manifest-sha256.txt');

let errors = 0;
if (!fs.existsSync(covPath)) {
  console.error('FAIL: Missing design-coverage-matrix.json');
  process.exit(1);
}

const cov = JSON.parse(fs.readFileSync(covPath, 'utf8'));
const mappedSet = new Set(cov.routes.map((r) => r.route));

const missingRoutes = actualRoutes.filter((r) => !mappedSet.has(r));
const unapproved = cov.routes.filter((r) => !r.designReferenceId || r.status !== 'STITCH_APPROVED_IMPLEMENTED');

if (missingRoutes.length > 0) {
  console.error('FAIL: Unmapped routes in App.tsx:', missingRoutes);
  errors += missingRoutes.length;
}
if (unapproved.length > 0) {
  console.error('FAIL: Routes missing approved Stitch reference:', unapproved.map((u) => u.route));
  errors += unapproved.length;
}

if (fs.existsSync(manifestPath)) {
  const lines = fs.readFileSync(manifestPath, 'utf8').trim().split('\n').filter(Boolean);
  for (const line of lines) {
    const [expectedHash, relFile] = line.split(/\s+/);
    const full = path.join(root, 'design/stitch/sadecbloom-v4', relFile);
    if (!fs.existsSync(full)) {
      console.error('FAIL: Missing reference file:', relFile);
      errors++;
      continue;
    }
    const actualHash = crypto.createHash('sha256').update(fs.readFileSync(full)).digest('hex');
    if (actualHash !== expectedHash) {
      console.error('FAIL: Hash mismatch for', relFile);
      errors++;
    }
  }
} else {
  console.error('FAIL: Missing manifest-sha256.txt');
  errors++;
}

console.log(`Design Coverage Check: ${actualRoutes.length} actual routes | ${cov.routes.length} mapped | ${unapproved.length} unapproved | errors: ${errors}`);
process.exit(errors > 0 ? 1 : 0);
