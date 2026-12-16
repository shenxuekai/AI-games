import { resolve } from 'node:path';

export const dataDirectory = resolve(process.env.AIGAMES_DATA_DIR || '.aigames');
export const gameOrigin = new URL(process.env.AIGAMES_GAME_URL || 'http://127.0.0.1:4322').origin;
export const frontendOrigin = new URL(process.env.AIGAMES_FRONTEND_URL || process.env.YOUCUO_SITE_URL || 'http://localhost:4323').origin;
export const maxGameBytes = 2 * 1024 * 1024;
export const maxZipBytes = 5 * 1024 * 1024;
export const maxExpandedZipBytes = 15 * 1024 * 1024;
export const maxPostBytes = maxZipBytes + 32 * 1024;
export const hourMillis = 60 * 60 * 1000;
export const roundMillis = hourMillis;
