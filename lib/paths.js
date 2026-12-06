import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

export const ENGINE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function findProject() {
  if (process.env.KWARTIERTJE_DIR) return path.resolve(process.env.KWARTIERTJE_DIR);
  for (let dir = process.cwd(); ; dir = path.dirname(dir)) {
    if (fs.existsSync(path.join(dir, 'data', 'config.yaml'))) return dir;
    if (path.dirname(dir) === dir) break;
  }
  return ENGINE;
}

export const PROJECT = findProject();
export const DATA = path.join(PROJECT, 'data');
export const SCANS = path.join(PROJECT, 'scans');
export const REFERENCE = path.join(PROJECT, 'reference');
export const ARCHIVE = path.join(PROJECT, 'archive');
export const EXPORT = path.join(PROJECT, 'export');

const require = createRequire(import.meta.url);
export const vendor = (pkg, sub) => path.join(path.dirname(require.resolve(`${pkg}/package.json`)), sub);
