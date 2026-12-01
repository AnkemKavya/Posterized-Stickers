import { connectToDatabase, getCollections } from '../db/database.js';
import { hashToken, parseCookies } from '../utils/crypto.js';

export const ADMIN_COOKIE_NAME = 'ps_admin_session';

// Simple in-memory login attempt limiter per IP (per serverless instance)
const loginAttempts = new Map();
const MAX_LOGIN_ATTEMPTS = 15;
const WINDOW_MS = 15 * 60 * 1000;

export function checkLoginRateLimit(req, res, next) {
  const ip = req.ip || req.socket?.remoteAddress || 'unknown';
  const now = Date.now();
  const entry = loginAttempts.get(ip);

  if (entry && now - entry.windowStart < WINDOW_MS) {
    if (entry.count >= MAX_LOGIN_ATTEMPTS) {
      return res.status(429).json({
        error: 'Too many login attempts. Please wait a few minutes and try again.'
      });
    }
  } else if (entry && now - entry.windowStart >= WINDOW_MS) {
    loginAttempts.delete(ip);
  }
  next();
}

export function recordFailedLogin(req) {
  const ip = req.ip || req.socket?.remoteAddress || 'unknown';
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || now - entry.windowStart >= WINDOW_MS) {
    loginAttempts.set(ip, { count: 1, windowStart: now });
  } else {
    entry.count += 1;
  }
}

export function clearFailedLogins(req) {
  const ip = req.ip || req.socket?.remoteAddress || 'unknown';
  loginAttempts.delete(ip);
}

export function extractAdminToken(req) {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) return token;
  }
  const cookies = parseCookies(req.headers.cookie);
  return cookies[ADMIN_COOKIE_NAME] || null;
}

export async function resolveAdminFromRequest(req) {
  const token = extractAdminToken(req);
  if (!token) return null;

  const tokenHash = hashToken(token);
  const { db } = await connectToDatabase();
  const c = getCollections(db);
  const nowIso = new Date().toISOString();

  const session = await c.adminSessions.findOne({ tokenHash });
  if (!session || session.revokedAt || session.expiresAt <= nowIso) {
    return null;
  }

  const admin = await c.admins.findOne({ _id: session.adminId });
  if (!admin || !admin.isActive) {
    return null;
  }

  await c.adminSessions.updateOne(
    { _id: session._id },
    { $set: { lastSeenAt: nowIso } }
  );

  return {
    sessionId: String(session._id),
    tokenHash,
    admin: {
      id: String(admin._id),
      username: admin.username,
      email: admin.email,
      name: admin.name,
      role: admin.role
    }
  };
}

export async function requireAdminAuth(req, res, next) {
  try {
    const resolved = await resolveAdminFromRequest(req);
    if (!resolved) {
      return res.status(401).json({
        error: 'Admin authentication required.'
      });
    }
    req.admin = resolved.admin;
    req.adminSessionId = resolved.sessionId;
    req.adminTokenHash = resolved.tokenHash;
    next();
  } catch (err) {
    next(err);
  }
}
