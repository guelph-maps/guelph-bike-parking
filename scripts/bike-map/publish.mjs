import { lstat, mkdir, mkdtemp, rename, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';

export async function publishFiles(files, move = rename) {
  const entries = [];
  const stagingDirectories = new Map();
  const targets = new Set();
  let preserveStaging = false;

  try {
    for (const [index, file] of files.entries()) {
      const target = resolve(file.path);
      if (targets.has(target)) throw new Error(`Duplicate bike-map output path: ${target}`);
      targets.add(target);

      const parent = dirname(target);
      await mkdir(parent, { recursive: true });
      let stagingDirectory = stagingDirectories.get(parent);
      if (!stagingDirectory) {
        stagingDirectory = await mkdtemp(join(parent, '.bike-map-refresh-'));
        stagingDirectories.set(parent, stagingDirectory);
      }

      const staged = join(stagingDirectory, `${index}-${basename(target)}`);
      const backup = join(stagingDirectory, `${index}.backup`);
      await writeFile(staged, file.text);
      entries.push({ target, staged, backup, hadPrevious: false, backedUp: false, published: false });
    }

    for (const entry of entries) {
      try {
        const info = await lstat(entry.target);
        if (!info.isFile() && !info.isSymbolicLink()) {
          throw new Error(`Refusing to replace non-file bike-map output: ${entry.target}`);
        }
        entry.hadPrevious = true;
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
      }
    }

    for (const entry of entries) {
      if (!entry.hadPrevious) continue;
      await move(entry.target, entry.backup);
      entry.backedUp = true;
    }

    for (const entry of entries) {
      await move(entry.staged, entry.target);
      entry.published = true;
    }
  } catch (error) {
    const rollbackErrors = [];
    for (const entry of entries.toReversed()) {
      let removeError;
      if (entry.published) {
        try {
          await rm(entry.target, { force: true });
        } catch (rollbackError) {
          removeError = rollbackError;
        }
      }
      if (entry.backedUp) {
        try {
          await move(entry.backup, entry.target);
          entry.backedUp = false;
        } catch (rollbackError) {
          rollbackErrors.push(`${entry.target} from ${entry.backup}: ${rollbackError.message}`);
        }
      } else if (removeError) {
        rollbackErrors.push(`${entry.target}: ${removeError.message}`);
      }
    }
    if (rollbackErrors.length) {
      const backups = entries.filter((entry) => entry.backedUp).map((entry) => entry.backup);
      preserveStaging = backups.length > 0;
      const recovery = backups.length ? ` Original files retained at: ${backups.join(', ')}.` : '';
      throw new Error(`Bike-map publish failed: ${error.message}; rollback was incomplete: ${rollbackErrors.join('; ')}.${recovery}`, {
        cause: error,
      });
    }
    throw new Error(`Bike-map publish failed; previous outputs were restored: ${error.message}`, { cause: error });
  } finally {
    if (!preserveStaging) {
      await Promise.all([...stagingDirectories.values()].map((directory) =>
        rm(directory, { recursive: true, force: true })));
    }
  }
}
