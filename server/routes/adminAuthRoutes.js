import express from 'express';
import { ENV } from '../config/env.js';
import { connectToDatabase, getCollections } from '../db/database.js';
import {
  verifyPassword,
  generateSessionToken,
  hashToken
} from '../utils/crypto.js';
import { logAdminActivity } from '../utils/adminActivity.js';
import {
  ADMIN_COOKIE_NAME,
  checkLoginRateLimit,
  recordFailedLogin,
  clearFailedLogins,
  extractAdminToken,
  resolveAdminFromRequest
} from '../middleware/auth.js';

const router = express.Router();

function isSecureRequest(req) {
  return Boolean(req.secure || req.headers['x-forwarded-proto'] === 'https');
}

function setSessionCookie(req, res, token, maxAgeSeconds) {
  const parts = [
    `${ADMIN_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSeconds}`
  ];
  if (isSecureRequest(req)) {
    parts.push('Secure');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(req, res) {
  const parts = [
    `${ADMIN_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0'
  ];
  if (isSecureRequest(req)) {
    parts.push('Secure');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

// POST /api/admin/auth/login
router.post('/login', checkLoginRateLimit, async (req, res, next) => {
  try {
    const rawIdentifier = req.body?.identifier ?? req.body?.email ?? req.body?.username ?? '';
    const password = req.body?.password ?? '';

    const identifier = typeof rawIdentifier === 'string' ? rawIdentifier.trim().toLowerCase() : '';
    if (!identifier || typeof password !== 'string' || !password) {
      return res.status(400).json({
        error: 'Please enter both admin username/email and password.'
      });
    }

    const { db } = await connectToDatabase();
    const c = getCollections(db);

    const admin = await c.admins.findOne({
      $or: [
        { usernameLower: identifier },
        { emailLower: identifier }
      ]
    });

    if (!admin || !admin.isActive || !verifyPassword(password, admin.passwordHash)) {
      recordFailedLogin(req);
      await logAdminActivity(db, {
        admin: {
          id: admin ? String(admin._id) : '',
          name: admin?.name || identifier,
          email: admin?.email || '',
          username: admin?.username || identifier
        },
        action: 'ADMIN_LOGIN_FAILED',
        category: 'security',
        targetType: 'admin',
        targetId: identifier,
        summary: `Failed admin sign-in attempt for "${identifier}"`
      });

      return res.status(401).json({
        error: 'Invalid admin credentials. Please verify your username/email and password.'
      });
    }

    clearFailedLogins(req);

    const token = generateSessionToken();
    const tokenHash = hashToken(token);
    const now = new Date();
    const nowIso = now.toISOString();
    const ttlSeconds = ENV.SESSION_TTL_HOURS * 3600;
    const expiresAtIso = new Date(now.getTime() + ttlSeconds * 1000).toISOString();
    const userAgent = String(req.headers['user-agent'] || '').slice(0, 250);

    await c.adminSessions.insertOne({
      adminId: admin._id,
      tokenHash,
      userAgent,
      expiresAt: expiresAtIso,
      revokedAt: null,
      createdAt: nowIso,
      lastSeenAt: nowIso
    });

    const existingLoginCount = await c.loginActivity.countDocuments({
      accountType: 'admin',
      accountId: String(admin._id)
    });

    await c.loginActivity.insertOne({
      accountType: 'admin',
      accountId: String(admin._id),
      userName: admin.name,
      email: admin.email,
      phone: '',
      loginAt: nowIso,
      lastActiveAt: nowIso,
      visitCount: existingLoginCount + 1
    });

    const adminPayload = {
      id: String(admin._id),
      username: admin.username,
      email: admin.email,
      name: admin.name,
      role: admin.role
    };

    await logAdminActivity(db, {
      admin: adminPayload,
      action: 'ADMIN_LOGIN',
      category: 'auth',
      targetType: 'admin',
      targetId: adminPayload.id,
      summary: `${admin.name} signed in to Admin Panel`
    });

    setSessionCookie(req, res, token, ttlSeconds);

    return res.json({ admin: adminPayload });
  } catch (err) {
    next(err);
  }
});

// GET /api/admin/auth/me
router.get('/me', async (req, res, next) => {
  try {
    const resolved = await resolveAdminFromRequest(req);
    if (!resolved) {
      return res.status(401).json({ error: 'Not authenticated' });
    }
    return res.json({ admin: resolved.admin });
  } catch (err) {
    next(err);
  }
});

// POST /api/admin/auth/logout
router.post('/logout', async (req, res, next) => {
  try {
    const token = extractAdminToken(req);
    if (token) {
      const { db } = await connectToDatabase();
      const c = getCollections(db);
      const resolved = await resolveAdminFromRequest(req);
      const tokenHash = hashToken(token);
      const nowIso = new Date().toISOString();

      await c.adminSessions.updateOne(
        { tokenHash, revokedAt: null },
        { $set: { revokedAt: nowIso } }
      );

      if (resolved?.admin) {
        await logAdminActivity(db, {
          admin: resolved.admin,
          action: 'ADMIN_LOGOUT',
          category: 'auth',
          targetType: 'admin',
          targetId: resolved.admin.id,
          summary: `${resolved.admin.name} signed out of Admin Panel`
        });
      }
    }
    clearSessionCookie(req, res);
    return res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

export default router;
