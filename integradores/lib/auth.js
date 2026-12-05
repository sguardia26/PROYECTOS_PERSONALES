const crypto = require('crypto');

const TOKEN_SECRET = process.env.JWT_SECRET || 'CEN406_NONOGASTA_INTEGRATOR_SECRET_2026_SGUARDIA';
const DEFAULT_ADMIN_USER = process.env.ADMIN_USER || 'sguardia';
const DEFAULT_ADMIN_PASS = process.env.ADMIN_PASS || 'CEN406#2026';

// In-memory rate limiter for admin login
const loginAttempts = new Map();
const MAX_ATTEMPTS = 10;
const WINDOW_MS = 10 * 60 * 1000;

function base64UrlEncode(input) {
  return Buffer.from(input).toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function base64UrlDecode(str) {
  let padded = str.replace(/-/g, '+').replace(/_/g, '/');
  while (padded.length % 4 !== 0) padded += '=';
  return Buffer.from(padded, 'base64').toString('utf8');
}

function signToken(payload, expiresInSeconds = 8 * 3600) {
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const now = Math.floor(Date.now() / 1000);
  const body = base64UrlEncode(JSON.stringify({ ...payload, iat: now, exp: now + expiresInSeconds }));
  const signature = crypto
    .createHmac('sha256', TOKEN_SECRET)
    .update(`${header}.${body}`)
    .digest('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
  return `${header}.${body}.${signature}`;
}

function verifyToken(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, body, sig] = parts;
  const expected = crypto
    .createHmac('sha256', TOKEN_SECRET)
    .update(`${header}.${body}`)
    .digest('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const decoded = JSON.parse(base64UrlDecode(body));
    const now = Math.floor(Date.now() / 1000);
    if (decoded.exp && decoded.exp < now) return null;
    return decoded;
  } catch {
    return null;
  }
}

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPasswordHash(password, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  const derived = crypto.scryptSync(String(password), salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

function verifyAdminCredentials(username, password, config) {
  const cleanUser = String(username || '').trim().toLowerCase();
  const cleanPass = String(password || '');
  const allowedUsers = new Set([
    DEFAULT_ADMIN_USER.toLowerCase(),
    'admin',
    String(config?.admin?.username || '').trim().toLowerCase()
  ]);
  allowedUsers.delete('');

  if (!allowedUsers.has(cleanUser)) return false;

  if (config?.admin?.passwordHash) {
    return verifyPasswordHash(cleanPass, config.admin.passwordHash);
  }
  const expectedPass = Buffer.from(DEFAULT_ADMIN_PASS);
  const providedPass = Buffer.from(cleanPass);
  if (expectedPass.length !== providedPass.length) return false;
  return crypto.timingSafeEqual(expectedPass, providedPass);
}

function checkRateLimit(ip) {
  const key = String(ip || 'unknown');
  const now = Date.now();
  const record = loginAttempts.get(key) || { count: 0, resetAt: now + WINDOW_MS };
  if (now > record.resetAt) {
    record.count = 0;
    record.resetAt = now + WINDOW_MS;
  }
  loginAttempts.set(key, record);
  return {
    allowed: record.count < MAX_ATTEMPTS,
    remaining: Math.max(0, MAX_ATTEMPTS - record.count),
    retryAfterSeconds: Math.ceil((record.resetAt - now) / 1000)
  };
}

function recordFailedLogin(ip) {
  const key = String(ip || 'unknown');
  const now = Date.now();
  const record = loginAttempts.get(key) || { count: 0, resetAt: now + WINDOW_MS };
  if (now > record.resetAt) {
    record.count = 1;
    record.resetAt = now + WINDOW_MS;
  } else {
    record.count += 1;
  }
  loginAttempts.set(key, record);
}

function clearLoginAttempts(ip) {
  loginAttempts.delete(String(ip || 'unknown'));
}

function extractBearerToken(req) {
  const authHeader = req.headers?.authorization || req.headers?.Authorization || '';
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  return null;
}

module.exports = {
  signToken,
  verifyToken,
  hashPassword,
  verifyPasswordHash,
  verifyAdminCredentials,
  checkRateLimit,
  recordFailedLogin,
  clearLoginAttempts,
  extractBearerToken,
  DEFAULT_ADMIN_USER
};
