// Exercise the real release path without tagging the checkout or replacing its _site.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';

const cwd = mkdtempSync(join(tmpdir(), 'parking-release-'));
const site = join(cwd, '_site');
const original = join(cwd, 'original');
const release = '0.0.0-test';

function build(ref) {
  execFileSync('bash', [resolve('scripts/build-site.sh'), ref, 'HEAD'], { cwd, stdio: 'inherit' });
}

try {
  execFileSync('git', [
    'clone', '--quiet', '--shared', '--no-checkout', '--no-tags', process.cwd(), '.'
  ], { cwd });
  execFileSync('git', ['tag', `v${release}`], { cwd });
  build('HEAD');
  renameSync(site, original);
  build(`v${release}`);

  // Measure each response separately, including its source map comment.
  let rawBefore = 0;
  let rawAfter = 0;
  let gzipBefore = 0;
  let gzipAfter = 0;
  for (const name of readdirSync(join(original, 'js'))) {
    if (!name.endsWith('.js')) continue;
    const source = readFileSync(join(original, 'js', name), 'utf8');
    const file = join(site, 'js', name);
    const code = readFileSync(file, 'utf8');
    assert.ok(code.endsWith(`//# sourceMappingURL=${name}.map`));
    const map = JSON.parse(readFileSync(`${file}.map`, 'utf8'));
    assert.equal(map.file, name);
    assert.deepEqual(map.sources, [name]);
    assert.deepEqual(map.sourcesContent, [source]);
    assert.ok(map.mappings.length > 0);
    rawBefore += Buffer.byteLength(source);
    rawAfter += Buffer.byteLength(code);
    gzipBefore += gzipSync(source).length;
    gzipAfter += gzipSync(code).length;
  }
  console.log(`App JavaScript: ${rawBefore} → ${rawAfter} bytes, gzip: ${gzipBefore} → ${gzipAfter} bytes`);
  assert.ok(gzipAfter < gzipBefore, 'Expected a smaller JavaScript download');
  execFileSync('diff', ['-qr', join(original, 'vendor'), join(site, 'vendor')], { stdio: 'inherit' });

  cpSync('tests/fixtures', join(site, 'tests/fixtures'), { recursive: true });
  execFileSync('playwright', ['test', ...process.argv.slice(2)], {
    stdio: 'inherit',
    env: { ...process.env, PARKING_TEST_SITE: site, PARKING_TEST_RELEASE: release }
  });
} finally {
  rmSync(cwd, { recursive: true, force: true });
}
