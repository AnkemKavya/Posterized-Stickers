import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const ROOT_DIR = path.resolve(__dirname, '..', '..');

function loadEnvFile() {
  const envPath = path.join(ROOT_DIR, '.env');
  if (!fs.existsSync(envPath)) return;

  const content = fs.readFileSync(envPath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = val;
    }
  }
}

loadEnvFile();

export const ENV = {
  PORT: Number(process.env.PORT) || 5000,
  MONGODB_URI: (process.env.MONGODB_URI || process.env.MONGODB_URL || '').trim(),
  MONGODB_DB_NAME: (process.env.MONGODB_DB_NAME || 'posterized_stickers').trim(),
  SESSION_TTL_HOURS: Math.max(1, Number(process.env.SESSION_TTL_HOURS) || 24),
  IS_VERCEL: Boolean(process.env.VERCEL),
  IS_PRODUCTION: process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL),
  ADMIN_SEED: {
    username: (process.env.ADMIN_USERNAME || 'admin').trim(),
    email: (process.env.ADMIN_EMAIL || 'admin@posterizedstickers.com').trim().toLowerCase(),
    name: (process.env.ADMIN_NAME || 'Store Administrator').trim(),
    password: process.env.ADMIN_PASSWORD || 'Posterized@Admin2026'
  }
};
