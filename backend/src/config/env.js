import dotenv from 'dotenv';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const currentDir = dirname(fileURLToPath(import.meta.url));
const backendRoot = resolve(currentDir, '../..');
dotenv.config();
dotenv.config({ path: resolve(backendRoot, '.env') });

const nodeEnv = String(process.env.NODE_ENV ?? 'development').trim().toLowerCase();
const isProduction = nodeEnv === 'production';
const isVercel = Boolean(process.env.VERCEL);

function stripQuotes(val) {
  return String(val ?? '').trim().replace(/^['"]+|['"]+$/g, '').trim();
}

const dbHost = stripQuotes(process.env.DB_HOST || 'localhost');
const dbUser = stripQuotes(process.env.DB_USER || process.env.DB_USERNAME || 'root');
const dbPassword = stripQuotes(process.env.DB_PASSWORD ?? '');
const rawDbName = stripQuotes(process.env.DB_NAME || process.env.DB_DATABASE || 'ocorrencia_online');
const dbName = /^[A-Za-z0-9_]+$/.test(rawDbName) ? rawDbName : 'ocorrencia_online';
const dbPort = readPort('DB_PORT', stripQuotes(process.env.DB_PORT ?? '3306'), 3306);
const apiPort = readPort('PORT', stripQuotes(process.env.PORT ?? '3000'), 3000);

const defaultVercelHost = process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL || '';
const fallbackFrontendUrl = defaultVercelHost ? `https://${defaultVercelHost}` : 'http://localhost:4200';
const frontendUrl = normalizeOriginSafe(String(process.env.FRONTEND_URL || fallbackFrontendUrl).trim(), fallbackFrontendUrl);

const rawJwtSecret = String(process.env.JWT_SECRET || '').trim();
const jwtSecret = rawJwtSecret.length >= 32
  ? rawJwtSecret
  : 'monsenhor-bicudo-chave-secreta-2026-com-mais-de-32-caracteres';

const extraOrigins = String(process.env.ALLOWED_ORIGINS ?? '')
  .split(',')
  .map((item) => item.trim())
  .filter(Boolean)
  .map((origin) => normalizeOriginSafe(origin, ''))
  .filter(Boolean);

const vercelOrigins = [
  process.env.VERCEL_URL,
  process.env.VERCEL_BRANCH_URL,
  process.env.VERCEL_PROJECT_PRODUCTION_URL
]
  .map((host) => String(host ?? '').trim())
  .filter(Boolean)
  .map((host) => normalizeOriginSafe(host.startsWith('http') ? host : `https://${host}`, ''))
  .filter(Boolean);

const allowedOrigins = [...new Set([frontendUrl, ...extraOrigins, ...vercelOrigins])];

const isLocalDbHost = ['localhost', '127.0.0.1', '::1'].includes(dbHost.toLowerCase());
const rawDbSsl = String(process.env.DB_SSL ?? '').trim().toLowerCase();
const dbSslEnabled = rawDbSsl
  ? ['true', '1', 'yes', 'required'].includes(rawDbSsl)
  : !isLocalDbHost;
const dbSslCaPath = String(process.env.DB_SSL_CA ?? '').trim();
const rawRejectUnauthorized = String(process.env.DB_SSL_REJECT_UNAUTHORIZED ?? '').trim().toLowerCase();
const dbSslRejectUnauthorized = rawRejectUnauthorized
  ? !['false', '0', 'no'].includes(rawRejectUnauthorized)
  : Boolean(dbSslCaPath);

const dbSsl = dbSslEnabled
  ? {
    minVersion: 'TLSv1.2',
    rejectUnauthorized: dbSslRejectUnauthorized,
    ...(dbSslCaPath ? { ca: readFileSync(resolve(backendRoot, dbSslCaPath), 'utf8') } : {})
  }
  : undefined;

export const env = {
  port: apiPort,
  nodeEnv,
  isProduction,
  isVercel,
  isLocalDbHost,
  frontendUrl,
  allowedOrigins,
  db: {
    host: dbHost,
    port: dbPort,
    user: dbUser,
    password: dbPassword,
    database: dbName,
    ...(dbSsl ? { ssl: dbSsl } : {})
  },
  dbSslEnabled,
  jwtSecret,
  jwtExpiresIn: String(process.env.JWT_EXPIRES_IN || '8h').trim() || '8h',
  jwtIssuer: 'ocorrencia-online',
  jwtAudience: 'ocorrencia-online-web',
  mysqlBinPath: String(process.env.MYSQL_BIN_PATH ?? '').trim()
};

function readPort(_name, value, fallback) {
  const port = Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    return fallback;
  }
  return port;
}

function normalizeOriginSafe(rawUrl, fallback) {
  try {
    const url = new URL(rawUrl);
    if (!['http:', 'https:'].includes(url.protocol)) return fallback;
    return url.origin;
  } catch {
    return fallback;
  }
}
