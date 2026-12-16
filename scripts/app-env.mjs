import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = fileURLToPath(new URL('../', import.meta.url));

const envFile = process.env.AIGAMES_ENV_FILE;
try {
  process.loadEnvFile(resolve(root, envFile || '.env'));
} catch (error) {
  if (envFile || error.code !== 'ENOENT') throw error;
}

export const dataDir = resolve(root, process.env.AIGAMES_DATA_DIR || '.aigames');
export const backupDir = resolve(root, process.env.AIGAMES_BACKUP_DIR || resolve(dataDir, 'backups'));
process.env.AIGAMES_DATA_DIR = dataDir;
