#!/usr/bin/env node
// Schema examples plus multi-feature post-processing tests, using the build's Planetiler jar.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const jar = resolve(process.env.PLANETILER_JAR || join(root, 'build', 'planetiler.jar'));
if (!existsSync(jar)) {
  console.error(`test-tiles: Planetiler jar not found: ${jar}\nSet PLANETILER_JAR to the jar used by the tile build.`);
  process.exit(1);
}
const java = process.env.JAVA_HOME
  ? join(process.env.JAVA_HOME, 'bin', process.platform === 'win32' ? 'java.exe' : 'java')
  : 'java';
const schema = join(root, 'scripts', 'tiles', 'schema.yml');
for (const args of [
  ['-jar', jar, 'verify', schema],
  ['--class-path', jar, join(root, 'tests', 'TransportationDirectionTest.java'), schema]
]) {
  const run = spawnSync(java, args, { cwd: root, stdio: 'inherit' });
  if (run.error) console.error(`test-tiles: could not start ${java}: ${run.error.message}`);
  if (run.status !== 0) process.exit(run.status || 1);
}
