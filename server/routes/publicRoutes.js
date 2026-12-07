import crypto from 'node:crypto';
import express from 'express';
import { Binary } from 'mongodb';
import { ENV } from '../config/env.js';
import { connectToDatabase, getCollections, formatProductDoc } from '../db/database.js';
import {
  hashPassword,
  verifyPassword,
  generateSessionToken,
  hashToken,
  parseCookies
} from '../utils/crypto.js';

const router = express.Router();

const CUSTOMER_COOKIE_NAME = 'ps_customer_session';
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const MAX_EMBEDDED_ORDER_IMAGE_BYTES = 4 * 1024 * 1024;
const ALLOWED_MIME_EXT = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/webp': 'webp'
};

function isSecureRequest(req) {
  return Boolean(req.secure || req.headers['x-forwarded-proto'] === 'https');
}

function setCustomerCookie(req, res, token, maxAgeSeconds) {
  const parts = [
    `${CUSTOMER_COOKIE_NAME}=${encodeURIComponent(token)}`,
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

function clearCustomerCookie(req, res) {
  const parts = [
    `${CUSTOMER_COOKIE_NAME}=`,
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

async function resolveOptionalCustomerSession(req, c) {
  const cookies = parseCookies(req.headers.cookie);
  const token = cookies[CUSTOMER_COOKIE_NAME];
  if (!token) return null;

  const tokenHash = hashToken(token);
  const nowIso = new Date().toISOString();
  const session = await c.customerSessions.findOne({ tokenHash });
  if (!session || session.revokedAt || session.expiresAt <= nowIso) {
    return null;
  }

  const customer = await c.customers.findOne({ _id: session.customerId });
  if (!customer) return null;

  await Promise.all([
    c.customerSessions.updateOne({ _id: session._id }, { $set: { lastSeenAt: nowIso } }),
    c.customers.updateOne({ _id: customer._id }, { $set: { lastActiveAt: nowIso } })
  ]);

  return { session, customer };
}

const CUSTOMER_ID_REGEX = /^cust_[a-zA-Z0-9_-]{8,48}$/;
const VISITOR_ID_REGEX = /^[a-zA-Z0-9_-]{6,64}$/;

function sanitizeVisitorId(raw) {
  return String(raw || '').trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
}

function parseGuestIdentifiers({ rawCustomerId, rawVisitorId }) {
  const hasCustomerId =
    rawCustomerId !== undefined && rawCustomerId !== null && String(rawCustomerId).trim() !== '';
  const hasVisitorId =
    rawVisitorId !== undefined && rawVisitorId !== null && String(rawVisitorId).trim() !== '';

  const customerId = hasCustomerId ? String(rawCustomerId).trim() : '';
  const visitorId = hasVisitorId ? String(rawVisitorId).trim() : '';

  if (hasCustomerId && !CUSTOMER_ID_REGEX.test(customerId)) {
    return { customerId: '', visitorId: '', error: 'Invalid guest customerId format.' };
  }
  if (hasVisitorId && !VISITOR_ID_REGEX.test(visitorId)) {
    return { customerId: '', visitorId: '', error: 'Invalid visitorId format.' };
  }
  return { customerId, visitorId, error: null };
}

function generateCustomerId() {
  return `cust_${crypto.randomBytes(8).toString('hex')}`;
}

function buildProfileFields(cust) {
  const houseFlat = String(cust?.houseFlat || '').trim().slice(0, 140);
  const streetArea = String(cust?.streetArea || '').trim().slice(0, 200);
  const landmark = String(cust?.landmark || '').trim().slice(0, 140);
  const rawAddress = String(cust?.address || '').trim().slice(0, 300);
  const combinedAddress =
    [houseFlat, streetArea, landmark ? `Near ${landmark}` : ''].filter(Boolean).join(', ') ||
    rawAddress;

  return {
    name: String(cust?.name || '').trim().slice(0, 120),
    phone: String(cust?.phone || '').trim().slice(0, 30),
    email: String(cust?.email || '').trim().slice(0, 140),
    houseFlat,
    streetArea,
    landmark,
    address: combinedAddress,
    pincode: String(cust?.pincode || '').trim().slice(0, 16),
    city: String(cust?.city || '').trim().slice(0, 80),
    state: String(cust?.state || '').trim().slice(0, 80)
  };
}

function formatCustomerProfile(doc) {
  if (!doc) return null;
  return {
    customerId: doc.customerId || '',
    name: doc.name || '',
    phone: doc.phone || '',
    email: doc.email || '',
    houseFlat: doc.houseFlat || '',
    streetArea: doc.streetArea || '',
    landmark: doc.landmark || '',
    address: doc.address || '',
    pincode: doc.pincode || '',
    city: doc.city || '',
    state: doc.state || '',
    createdAt: doc.createdAt || '',
    updatedAt: doc.updatedAt || '',
    lastOrderAt: doc.lastOrderAt || ''
  };
}

function hasCustomerProfileData(doc) {
  if (!doc) return false;
  return Boolean(
    doc.name || doc.phone || doc.address || doc.houseFlat || doc.streetArea || doc.email
  );
}

function upsertDefaultAddressList(existingAddresses, profileFields) {
  const list = Array.isArray(existingAddresses) ? existingAddresses.slice(0, 20) : [];
  const hasAddr = Boolean(
    profileFields.address || profileFields.houseFlat || profileFields.streetArea
  );
  if (!hasAddr) return list;

  const addrPayload = {
    isDefault: true,
    fullName: profileFields.name || '',
    phone: profileFields.phone || '',
    houseFlat: profileFields.houseFlat || '',
    streetArea: profileFields.streetArea || '',
    landmark: profileFields.landmark || '',
    addressLine: profileFields.address || '',
    city: profileFields.city || '',
    state: profileFields.state || '',
    pincode: profileFields.pincode || ''
  };

  const defaultIdx = list.findIndex(a => a.isDefault);
  if (defaultIdx >= 0) {
    list[defaultIdx] = { ...list[defaultIdx], ...addrPayload };
    return list;
  }

  const matchingIdx = list.findIndex(
    a => a.addressLine === addrPayload.addressLine && a.pincode === addrPayload.pincode
  );
  if (matchingIdx >= 0) {
    return list.map((a, i) =>
      i === matchingIdx ? { ...a, ...addrPayload } : { ...a, isDefault: false }
    );
  }

  return [
    { id: `addr-${Date.now()}`, ...addrPayload },
    ...list.map(a => ({ ...a, isDefault: false }))
  ].slice(0, 20);
}

async function resolveCustomerRecord(c, { sessionInfo, customerId, visitorId, allowVisitorFallback = true }) {
  if (sessionInfo?.customer) {
    return sessionInfo.customer;
  }
  if (customerId) {
    return c.customers.findOne({ customerId, status: { $ne: 'cleared' } });
  }
  if (allowVisitorFallback && visitorId) {
    return c.customers.findOne({ visitorId, status: { $ne: 'cleared' } });
  }
  return null;
}

async function clearGuestCustomerDoc(c, existing, nowIso) {
  if (!existing) return;
  const unsetFields = { visitorId: '' };
  const setFields = {
    name: '',
    phone: '',
    houseFlat: '',
    streetArea: '',
    landmark: '',
    address: '',
    city: '',
    state: '',
    pincode: '',
    addresses: [],
    status: 'cleared',
    clearedAt: nowIso,
    updatedAt: nowIso
  };
  if (!existing.isRegistered) {
    setFields.email = '';
    unsetFields.emailLower = '';
  }
  await c.customers.updateOne(
    { _id: existing._id },
    { $set: setFields, $unset: unsetFields }
  );
}

function normalizeAddressItem(addr, idx = 0) {
  const houseFlat = String(addr?.houseFlat || '').trim().slice(0, 140);
  const streetArea = String(addr?.streetArea || '').trim().slice(0, 200);
  const landmark = String(addr?.landmark || '').trim().slice(0, 140);
  const rawLine = String(addr?.addressLine || '').trim().slice(0, 300);
  const addressLine =
    rawLine || [houseFlat, streetArea, landmark ? `Near ${landmark}` : ''].filter(Boolean).join(', ');
  return {
    id: String(addr?.id || `addr-${Date.now()}-${idx}`),
    isDefault: Boolean(addr?.isDefault),
    fullName: String(addr?.fullName || '').trim().slice(0, 120),
    phone: String(addr?.phone || '').trim().slice(0, 30),
    houseFlat,
    streetArea,
    landmark,
    addressLine,
    city: String(addr?.city || '').trim().slice(0, 80),
    state: String(addr?.state || '').trim().slice(0, 80),
    pincode: String(addr?.pincode || '').trim().slice(0, 16)
  };
}

function normalizeCustomDesignItem(d, idx = 0) {
  return {
    id: String(d?.id || `design-${Date.now()}-${idx}`),
    name: String(d?.name || 'Custom Design').trim().slice(0, 120),
    type: String(d?.type || 'Custom Poster').trim().slice(0, 80),
    size: String(d?.size || 'A4').trim().slice(0, 40),
    layout: String(d?.layout || 'Minimal').trim().slice(0, 60),
    customText: String(d?.customText || '').trim().slice(0, 200),
    previewImage: String(d?.previewImage || '').startsWith('/api/uploads/')
      ? String(d.previewImage).slice(0, 300)
      : (String(d?.previewImage || '').startsWith('http') ? String(d.previewImage).slice(0, 500) : ''),
    createdAt: String(d?.createdAt || new Date().toISOString().split('T')[0])
  };
}

function detectDeviceType(explicitType, userAgent = '') {
  if (explicitType && ['Desktop', 'Mobile', 'Tablet'].includes(explicitType)) {
    return explicitType;
  }
  const ua = String(userAgent).toLowerCase();
  if (/ipad|tablet|playbook|silk|(android(?!.*mobile))/i.test(ua)) {
    return 'Tablet';
  }
  if (/mobile|iphone|ipod|android|blackberry|iemobile|opera mini/i.test(ua)) {
    return 'Mobile';
  }
  return 'Desktop';
}

function parseImageDataUrl(dataUrl) {
  if (!dataUrl || typeof dataUrl !== 'string') return null;
  const match = /^data:(image\/[a-zA-Z0-9+.-]+);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!match) return null;

  const mimeType = match[1].toLowerCase();
  const ext = ALLOWED_MIME_EXT[mimeType];
  if (!ext) return null;

  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length === 0 || buffer.length > MAX_UPLOAD_BYTES) {
    return null;
  }

  return { mimeType, ext, buffer };
}

function sanitizeFileName(rawName, fallbackName) {
  const cleaned = String(rawName || '').trim().replace(/[^a-zA-Z0-9._-]/g, '_');
  return cleaned.slice(0, 120) || fallbackName;
}

async function saveCustomerImageToMongo(c, {
  dataUrl,
  originalFileName = '',
  visitorId = '',
  productType = '',
  orderId = null,
  prefix = 'img'
}) {
  const parsed = parseImageDataUrl(dataUrl);
  if (!parsed) return null;

  const safePrefix = String(prefix || 'img').replace(/[^A-Za-z0-9_-]/g, '');
  const randomSuffix = crypto.randomBytes(5).toString('hex');
  const assetId = `${safePrefix}-${Date.now().toString(36)}-${randomSuffix}`;
  const defaultFileName = `${assetId}.${parsed.ext}`;
  const fileName = sanitizeFileName(originalFileName, defaultFileName);
  const nowIso = new Date().toISOString();

  const binaryData = new Binary(parsed.buffer);

  await c.customerImages.insertOne({
    assetId,
    fileName,
    originalName: fileName,
    mimeType: parsed.mimeType,
    sizeBytes: parsed.buffer.length,
    data: binaryData,
    visitorId: String(visitorId || '').slice(0, 64),
    productType: String(productType || '').slice(0, 80),
    orderId: orderId || null,
    createdAt: nowIso
  });

  return {
    assetId,
    fileName,
    mimeType: parsed.mimeType,
    sizeBytes: parsed.buffer.length,
    binaryData,
    imageRef: `/api/uploads/${assetId}`
  };
}

function formatLocalDateTime(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  const seconds = String(date.getSeconds()).padStart(2, '0');
  return {
    orderDate: `${year}-${month}-${day}`,
    orderTime: `${hours}:${minutes}:${seconds}`
  };
}

// GET /api/health
router.get('/health', async (_req, res, next) => {
  try {
    const { db } = await connectToDatabase();
    await db.command({ ping: 1 });
    res.json({
      status: 'ok',
      database: 'mongodb',
      dbName: db.databaseName,
      timestamp: new Date().toISOString()
    });
  } catch (err) {
    next(err);
  }
});

// ==================== CUSTOMER DETAILS (SAVED DIRECTLY IN MONGODB, NO LOGIN REQUIRED) ====================

// GET /api/customer/details?customerId=...&visitorId=...
router.get('/customer/details', async (req, res, next) => {
  try {
    const { customerId, visitorId, error } = parseGuestIdentifiers({
      rawCustomerId: req.query.customerId,
      rawVisitorId: req.query.visitorId
    });
    if (error) {
      return res.status(400).json({ error });
    }

    const { db } = await connectToDatabase();
    const c = getCollections(db);
    const sessionInfo = await resolveOptionalCustomerSession(req, c);

    // When a specific customerId is supplied, do not fall back to another visitor's profile
    const doc = await resolveCustomerRecord(c, {
      sessionInfo,
      customerId,
      visitorId,
      allowVisitorFallback: !customerId
    });

    if (!doc) {
      if (customerId) {
        const clearedDoc = await c.customers.findOne(
          { customerId, status: 'cleared' },
          { projection: { _id: 1, updatedAt: 1 } }
        );
        if (clearedDoc) {
          return res.json({
            found: true,
            cleared: true,
            customerId: null,
            customer: null,
            addresses: [],
            customDesigns: [],
            updatedAt: clearedDoc.updatedAt || ''
          });
        }
      }
      return res.json({
        found: false,
        customerId: null,
        customer: null,
        addresses: [],
        customDesigns: []
      });
    }

    const hasProfile = hasCustomerProfileData(doc);
    if (hasProfile && !doc.customerId) {
      const assignedId = generateCustomerId();
      await c.customers.updateOne({ _id: doc._id }, { $set: { customerId: assignedId } });
      doc.customerId = assignedId;
    }

    return res.json({
      found: true,
      customerId: doc.customerId || null,
      customer: hasProfile ? formatCustomerProfile(doc) : null,
      addresses: Array.isArray(doc.addresses) ? doc.addresses : [],
      customDesigns: Array.isArray(doc.customDesigns) ? doc.customDesigns : [],
      updatedAt: doc.updatedAt || ''
    });
  } catch (err) {
    next(err);
  }
});

// PUT /api/customer/details
router.put('/customer/details', async (req, res, next) => {
  try {
    const rawCustomerId = req.body?.customerId || req.body?.customer?.customerId;
    const { customerId, visitorId, error } = parseGuestIdentifiers({
      rawCustomerId,
      rawVisitorId: req.body?.visitorId
    });
    if (error) {
      return res.status(400).json({ error });
    }

    const { db } = await connectToDatabase();
    const c = getCollections(db);
    const sessionInfo = await resolveOptionalCustomerSession(req, c);

    if (!sessionInfo && !customerId && !visitorId) {
      return res.status(400).json({ error: 'Valid customerId, visitorId, or session is required.' });
    }

    const nowIso = new Date().toISOString();
    let existing = await resolveCustomerRecord(c, {
      sessionInfo,
      customerId,
      visitorId,
      allowVisitorFallback: !customerId
    });

    // If an offline-generated customerId wasn't stored in MongoDB yet, check whether the same visitorId
    // owns a legacy profile with no customerId so we upgrade it instead of duplicating.
    if (!existing && customerId && visitorId && !sessionInfo) {
      const byVisitor = await c.customers.findOne({ visitorId, status: { $ne: 'cleared' } });
      if (byVisitor && (!byVisitor.customerId || byVisitor.customerId === customerId)) {
        existing = byVisitor;
      }
    }

    // Guard against stale local cache overwriting a newer database record
    if (existing && req.body?.ifUnmodifiedSince && existing.updatedAt) {
      const dbTime = Date.parse(existing.updatedAt);
      const clientBaseTime = Date.parse(req.body.ifUnmodifiedSince);
      if (Number.isFinite(dbTime) && Number.isFinite(clientBaseTime) && dbTime > clientBaseTime) {
        return res.status(409).json({
          conflict: true,
          error: 'A newer profile exists in the database.',
          customerId: existing.customerId || null,
          customer: hasCustomerProfileData(existing) ? formatCustomerProfile(existing) : null,
          addresses: existing.addresses || [],
          customDesigns: existing.customDesigns || []
        });
      }
    }

    if (req.body?.customer === null) {
      await clearGuestCustomerDoc(c, existing, nowIso);
      return res.json({
        saved: true,
        cleared: true,
        customerId: null,
        customer: null,
        addresses: [],
        customDesigns: Array.isArray(existing?.customDesigns) ? existing.customDesigns : []
      });
    }

    const resolvedCustomerId = existing?.customerId || customerId || generateCustomerId();
    const updateFields = {
      customerId: resolvedCustomerId,
      status: 'active',
      clearedAt: null,
      updatedAt: nowIso,
      lastActiveAt: nowIso
    };

    if (visitorId) {
      updateFields.visitorId = visitorId;
    }

    if (req.body?.customer && typeof req.body.customer === 'object') {
      const profileFields = buildProfileFields(req.body.customer);
      Object.assign(updateFields, profileFields);
      if (profileFields.email && existing?.isRegistered) {
        updateFields.emailLower = profileFields.email.toLowerCase();
      }
      if (!Array.isArray(req.body?.addresses)) {
        updateFields.addresses = upsertDefaultAddressList(existing?.addresses, profileFields);
      }
    }

    if (Array.isArray(req.body?.addresses)) {
      updateFields.addresses = req.body.addresses.slice(0, 20).map(normalizeAddressItem);
    } else if (req.body?.customer && typeof req.body.customer === 'object') {
      updateFields.addresses = upsertDefaultAddressList(existing?.addresses, updateFields);
    }

    if (Array.isArray(req.body?.customDesigns)) {
      updateFields.customDesigns = req.body.customDesigns.slice(0, 40).map(normalizeCustomDesignItem);
    }

    if (!existing) {
      await c.customers.insertOne({
        customerId: resolvedCustomerId,
        ...(visitorId ? { visitorId } : {}),
        name: updateFields.name || '',
        phone: updateFields.phone || '',
        email: updateFields.email || '',
        ...(updateFields.emailLower ? { emailLower: updateFields.emailLower } : {}),
        houseFlat: updateFields.houseFlat || '',
        streetArea: updateFields.streetArea || '',
        landmark: updateFields.landmark || '',
        address: updateFields.address || '',
        city: updateFields.city || '',
        state: updateFields.state || '',
        pincode: updateFields.pincode || '',
        addresses: updateFields.addresses || [],
        customDesigns: updateFields.customDesigns || [],
        isRegistered: false,
        passwordHash: null,
        visitCount: 1,
        status: 'active',
        clearedAt: null,
        lastOrderAt: '',
        lastActiveAt: nowIso,
        createdAt: nowIso,
        updatedAt: nowIso
      });
    } else {
      await c.customers.updateOne({ _id: existing._id }, { $set: updateFields });
    }

    const updated = existing
      ? await c.customers.findOne({ _id: existing._id })
      : await c.customers.findOne({ customerId: resolvedCustomerId });

    return res.json({
      saved: true,
      customerId: updated.customerId || resolvedCustomerId,
      customer: hasCustomerProfileData(updated) ? formatCustomerProfile(updated) : null,
      addresses: updated.addresses || [],
      customDesigns: updated.customDesigns || []
    });
  } catch (err) {
    // Handle rare sparse unique conflict gracefully without duplicating profiles
    if (err?.code === 11000 && (req.body?.customerId || req.body?.visitorId)) {
      try {
        const { db } = await connectToDatabase();
        const c = getCollections(db);
        const nowIso = new Date().toISOString();
        const cid = String(req.body?.customerId || req.body?.customer?.customerId || '').trim();
        const vid = String(req.body?.visitorId || '').trim();
        const filter = CUSTOMER_ID_REGEX.test(cid) ? { customerId: cid } : { visitorId: sanitizeVisitorId(vid) };
        const profileFields = buildProfileFields(req.body.customer || {});
        await c.customers.updateOne(filter, {
          $set: {
            ...profileFields,
            status: 'active',
            clearedAt: null,
            updatedAt: nowIso,
            lastActiveAt: nowIso
          }
        });
        const refreshed = await c.customers.findOne(filter);
        return res.json({
          saved: true,
          customerId: refreshed?.customerId || null,
          customer: hasCustomerProfileData(refreshed) ? formatCustomerProfile(refreshed) : null,
          addresses: refreshed?.addresses || [],
          customDesigns: refreshed?.customDesigns || []
        });
      } catch (retryErr) {
        return next(retryErr);
      }
    }
    next(err);
  }
});

// DELETE /api/customer/details - clears saved guest profile PII & unlinks device while keeping orders intact
router.delete('/customer/details', async (req, res, next) => {
  try {
    const rawCustomerId = req.query?.customerId || req.body?.customerId;
    const rawVisitorId = req.query?.visitorId || req.body?.visitorId;
    const { customerId, visitorId, error } = parseGuestIdentifiers({
      rawCustomerId,
      rawVisitorId
    });
    if (error) {
      return res.status(400).json({ error });
    }

    const { db } = await connectToDatabase();
    const c = getCollections(db);
    const sessionInfo = await resolveOptionalCustomerSession(req, c);

    if (!sessionInfo && !customerId && !visitorId) {
      return res.status(400).json({ error: 'Valid customerId, visitorId, or session is required.' });
    }

    const existing = await resolveCustomerRecord(c, {
      sessionInfo,
      customerId,
      visitorId,
      allowVisitorFallback: !customerId
    });

    if (existing) {
      await clearGuestCustomerDoc(c, existing, new Date().toISOString());
    }

    return res.json({ cleared: true, customerId: null });
  } catch (err) {
    next(err);
  }
});

// ==================== OPTIONAL CUSTOMER AUTHENTICATION (SAVED IN MONGODB DIRECTLY) ====================

router.post('/customer/auth/register', async (req, res, next) => {
  try {
    const name = String(req.body?.name || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const phone = String(req.body?.phone || '').trim();
    const password = String(req.body?.password || '');
    const visitorId = sanitizeVisitorId(req.body?.visitorId);

    if (!name || !email || password.length < 6) {
      return res.status(400).json({ error: 'Name, valid email, and password (6+ chars) are required.' });
    }

    const { db } = await connectToDatabase();
    const c = getCollections(db);

    const existingByEmail = await c.customers.findOne({ emailLower: email, isRegistered: true });
    if (existingByEmail) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const now = new Date();
    const nowIso = now.toISOString();
    const passwordHash = hashPassword(password);

    let customerDoc = visitorId ? await c.customers.findOne({ visitorId, isRegistered: false }) : null;
    if (customerDoc) {
      await c.customers.updateOne(
        { _id: customerDoc._id },
        {
          $set: {
            name,
            email,
            emailLower: email,
            phone: phone || customerDoc.phone || '',
            passwordHash,
            isRegistered: true,
            lastActiveAt: nowIso,
            updatedAt: nowIso
          },
          $inc: { visitCount: 1 }
        }
      );
      customerDoc = await c.customers.findOne({ _id: customerDoc._id });
    } else {
      const insertRes = await c.customers.insertOne({
        ...(visitorId ? { visitorId } : {}),
        name,
        email,
        emailLower: email,
        phone,
        address: '',
        city: '',
        state: '',
        pincode: '',
        addresses: [],
        customDesigns: [],
        isRegistered: true,
        passwordHash,
        visitCount: 1,
        lastActiveAt: nowIso,
        createdAt: nowIso,
        updatedAt: nowIso
      });
      customerDoc = await c.customers.findOne({ _id: insertRes.insertedId });
    }

    const token = generateSessionToken();
    const tokenHash = hashToken(token);
    const ttlSeconds = ENV.SESSION_TTL_HOURS * 3600;
    const expiresAtIso = new Date(now.getTime() + ttlSeconds * 1000).toISOString();

    await c.customerSessions.insertOne({
      customerId: customerDoc._id,
      tokenHash,
      expiresAt: expiresAtIso,
      revokedAt: null,
      createdAt: nowIso,
      lastSeenAt: nowIso
    });

    await c.loginActivity.insertOne({
      accountType: 'customer',
      accountId: String(customerDoc._id),
      userName: customerDoc.name,
      email: customerDoc.email,
      phone: customerDoc.phone || '',
      loginAt: nowIso,
      lastActiveAt: nowIso,
      visitCount: Number(customerDoc.visitCount || 1)
    });

    setCustomerCookie(req, res, token, ttlSeconds);
    return res.status(201).json({
      user: {
        id: String(customerDoc._id),
        name: customerDoc.name,
        email: customerDoc.email,
        phone: customerDoc.phone || ''
      }
    });
  } catch (err) {
    next(err);
  }
});

router.post('/customer/auth/login', async (req, res, next) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');

    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }

    const { db } = await connectToDatabase();
    const c = getCollections(db);

    const customerDoc = await c.customers.findOne({ emailLower: email, isRegistered: true });
    if (!customerDoc || !verifyPassword(password, customerDoc.passwordHash)) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const now = new Date();
    const nowIso = now.toISOString();
    const nextVisits = Number(customerDoc.visitCount || 0) + 1;

    await c.customers.updateOne(
      { _id: customerDoc._id },
      { $set: { lastActiveAt: nowIso, updatedAt: nowIso }, $inc: { visitCount: 1 } }
    );

    const token = generateSessionToken();
    const tokenHash = hashToken(token);
    const ttlSeconds = ENV.SESSION_TTL_HOURS * 3600;
    const expiresAtIso = new Date(now.getTime() + ttlSeconds * 1000).toISOString();

    await c.customerSessions.insertOne({
      customerId: customerDoc._id,
      tokenHash,
      expiresAt: expiresAtIso,
      revokedAt: null,
      createdAt: nowIso,
      lastSeenAt: nowIso
    });

    await c.loginActivity.insertOne({
      accountType: 'customer',
      accountId: String(customerDoc._id),
      userName: customerDoc.name,
      email: customerDoc.email,
      phone: customerDoc.phone || '',
      loginAt: nowIso,
      lastActiveAt: nowIso,
      visitCount: nextVisits
    });

    setCustomerCookie(req, res, token, ttlSeconds);
    return res.json({
      user: {
        id: String(customerDoc._id),
        name: customerDoc.name,
        email: customerDoc.email,
        phone: customerDoc.phone || ''
      }
    });
  } catch (err) {
    next(err);
  }
});

router.get('/customer/auth/me', async (req, res, next) => {
  try {
    const { db } = await connectToDatabase();
    const c = getCollections(db);
    const sessionInfo = await resolveOptionalCustomerSession(req, c);
    if (!sessionInfo) {
      return res.status(401).json({ error: 'Not authenticated' });
    }
    const { customer } = sessionInfo;
    return res.json({
      user: {
        id: String(customer._id),
        name: customer.name,
        email: customer.email,
        phone: customer.phone || ''
      }
    });
  } catch (err) {
    next(err);
  }
});

router.post('/customer/auth/logout', async (req, res, next) => {
  try {
    const cookies = parseCookies(req.headers.cookie);
    const token = cookies[CUSTOMER_COOKIE_NAME];
    if (token) {
      const { db } = await connectToDatabase();
      const c = getCollections(db);
      await c.customerSessions.updateOne(
        { tokenHash: hashToken(token), revokedAt: null },
        { $set: { revokedAt: new Date().toISOString() } }
      );
    }
    clearCustomerCookie(req, res);
    return res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

// ==================== WISHLISTS (SAVED DIRECTLY IN MONGODB) ====================

router.get('/wishlist', async (req, res, next) => {
  try {
    const { db } = await connectToDatabase();
    const c = getCollections(db);
    const sessionInfo = await resolveOptionalCustomerSession(req, c);
    const visitorId = sanitizeVisitorId(req.query.visitorId);

    let doc = null;
    if (sessionInfo) {
      doc = await c.wishlists.findOne({ customerId: String(sessionInfo.customer._id) });
    }
    if (!doc && visitorId) {
      doc = await c.wishlists.findOne({ visitorId });
    }

    if (!doc) {
      return res.json({ found: false, productIds: [] });
    }

    return res.json({
      found: true,
      productIds: Array.isArray(doc.productIds) ? doc.productIds : []
    });
  } catch (err) {
    next(err);
  }
});

router.put('/wishlist', async (req, res, next) => {
  try {
    const { db } = await connectToDatabase();
    const c = getCollections(db);
    const sessionInfo = await resolveOptionalCustomerSession(req, c);
    const visitorId = sanitizeVisitorId(req.body?.visitorId);

    if (!sessionInfo && !visitorId) {
      return res.status(400).json({ error: 'visitorId or customer session required.' });
    }

    const rawIds = Array.isArray(req.body?.productIds) ? req.body.productIds : [];
    const productIds = [...new Set(rawIds.map(id => String(id).trim()).filter(Boolean))].slice(0, 100);
    const nowIso = new Date().toISOString();

    const filter = sessionInfo ? { customerId: String(sessionInfo.customer._id) } : { visitorId };
    await c.wishlists.updateOne(
      filter,
      {
        $set: {
          ...(visitorId ? { visitorId } : {}),
          ...(sessionInfo ? { customerId: String(sessionInfo.customer._id) } : {}),
          productIds,
          updatedAt: nowIso
        },
        $setOnInsert: { createdAt: nowIso }
      },
      { upsert: true }
    );

    return res.json({ saved: true, productIds });
  } catch (err) {
    next(err);
  }
});

router.post('/wishlist/toggle', async (req, res, next) => {
  try {
    const { db } = await connectToDatabase();
    const c = getCollections(db);
    const sessionInfo = await resolveOptionalCustomerSession(req, c);
    const visitorId = sanitizeVisitorId(req.body?.visitorId);
    const productId = String(req.body?.productId || '').trim();

    if ((!sessionInfo && !visitorId) || !productId) {
      return res.status(400).json({ error: 'visitorId and productId are required.' });
    }

    const filter = sessionInfo ? { customerId: String(sessionInfo.customer._id) } : { visitorId };
    const existing = await c.wishlists.findOne(filter);
    const currentIds = Array.isArray(existing?.productIds) ? existing.productIds : [];
    const exists = currentIds.includes(productId);
    const nextIds = exists
      ? currentIds.filter(id => id !== productId)
      : [...currentIds, productId];

    const nowIso = new Date().toISOString();
    await c.wishlists.updateOne(
      filter,
      {
        $set: {
          ...(visitorId ? { visitorId } : {}),
          ...(sessionInfo ? { customerId: String(sessionInfo.customer._id) } : {}),
          productIds: nextIds,
          updatedAt: nowIso
        },
        $setOnInsert: { createdAt: nowIso }
      },
      { upsert: true }
    );

    return res.json({ saved: true, added: !exists, productIds: nextIds });
  } catch (err) {
    next(err);
  }
});

// ==================== GUEST/CUSTOMER CART PERSISTENCE (MONGODB) ====================

router.get('/cart', async (req, res, next) => {
  try {
    const { db } = await connectToDatabase();
    const c = getCollections(db);
    const sessionInfo = await resolveOptionalCustomerSession(req, c);
    const visitorId = sanitizeVisitorId(req.query.visitorId);

    let doc = null;
    if (sessionInfo) {
      doc = await c.carts.findOne({ customerId: String(sessionInfo.customer._id) });
    }
    if (!doc && visitorId) {
      doc = await c.carts.findOne({ visitorId });
    }

    if (!doc) {
      return res.json({ found: false, items: [] });
    }

    return res.json({
      found: true,
      items: Array.isArray(doc.items) ? doc.items : []
    });
  } catch (err) {
    next(err);
  }
});

router.put('/cart', async (req, res, next) => {
  try {
    const { db } = await connectToDatabase();
    const c = getCollections(db);
    const sessionInfo = await resolveOptionalCustomerSession(req, c);
    const visitorId = sanitizeVisitorId(req.body?.visitorId);

    if (!sessionInfo && !visitorId) {
      return res.status(400).json({ error: 'visitorId or customer session required.' });
    }

    const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
    const items = rawItems.slice(0, 100).map(item => ({
      id: String(item.id || ''),
      cartItemId: String(item.cartItemId || ''),
      title: String(item.title || '').slice(0, 160),
      price: Number(item.price) || 0,
      quantity: Math.max(1, Number(item.quantity) || 1),
      selectedSize: String(item.selectedSize || 'Standard').slice(0, 80),
      image: String(item.image || '').startsWith('data:image/')
        ? ''
        : String(item.image || '').slice(0, 1000),
      category: String(item.category || '').slice(0, 60),
      productType: String(item.productType || '').slice(0, 80),
      isCustom: Boolean(item.isCustom),
      customText: String(item.customText || '').slice(0, 200),
      customDesign: String(item.customDesign || '').slice(0, 100),
      customInstructions: String(item.customInstructions || '').slice(0, 300),
      uploadedFileName: String(item.uploadedFileName || '').slice(0, 120),
      addedAt: String(item.addedAt || new Date().toISOString())
    }));

    const nowIso = new Date().toISOString();
    const filter = sessionInfo ? { customerId: String(sessionInfo.customer._id) } : { visitorId };
    await c.carts.updateOne(
      filter,
      {
        $set: {
          ...(visitorId ? { visitorId } : {}),
          ...(sessionInfo ? { customerId: String(sessionInfo.customer._id) } : {}),
          items,
          updatedAt: nowIso
        },
        $setOnInsert: { createdAt: nowIso }
      },
      { upsert: true }
    );

    return res.json({ saved: true, items });
  } catch (err) {
    next(err);
  }
});

// ==================== INDIAN PIN CODE AUTOFILL LOOKUP ====================

router.get('/pincode/:pincode', async (req, res) => {
  const pincode = String(req.params.pincode || '').trim();
  if (!/^[1-9][0-9]{5}$/.test(pincode)) {
    return res.status(400).json({
      error: 'Please enter a valid 6-digit Indian PIN code (cannot start with 0).'
    });
  }

  try {
    const upstream = await fetch(`https://api.postalpincode.in/pincode/${pincode}`, {
      signal: AbortSignal.timeout(6000),
      headers: {
        Accept: 'application/json',
        'User-Agent': 'PosterizedStickers/1.0'
      }
    });

    if (!upstream.ok) {
      return res.status(502).json({
        error: 'PIN code lookup service is temporarily unavailable. Please enter City and State manually.'
      });
    }

    const payload = await upstream.json();
    const entry = Array.isArray(payload) ? payload[0] : null;
    const postOffice =
      entry?.Status === 'Success' && Array.isArray(entry.PostOffice) && entry.PostOffice.length > 0
        ? entry.PostOffice[0]
        : null;

    if (!postOffice) {
      return res.status(404).json({
        error: `PIN code ${pincode} was not found. Please check the PIN code or enter City and State manually.`
      });
    }

    const city = String(postOffice.District || postOffice.Block || postOffice.Division || '').trim();
    const state = String(postOffice.State || '').trim();

    if (!city || !state) {
      return res.status(404).json({
        error: `Location details for PIN code ${pincode} are unavailable. Please enter City and State manually.`
      });
    }

    return res.json({
      pincode,
      city,
      state,
      district: String(postOffice.District || '').trim(),
      postOfficeName: String(postOffice.Name || '').trim()
    });
  } catch {
    return res.status(502).json({
      error: 'Unable to verify PIN code right now. Please enter City and State manually.'
    });
  }
});

// ==================== CUSTOMER UPLOADED IMAGES ====================

// POST /api/customer-images - saves customer uploaded image directly to MongoDB
router.post('/customer-images', async (req, res, next) => {
  try {
    const {
      dataUrl,
      fileName = '',
      visitorId = '',
      productType = ''
    } = req.body || {};

    if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
      return res.status(400).json({ error: 'Valid JPG, PNG, or WebP image data is required.' });
    }

    const { db } = await connectToDatabase();
    const c = getCollections(db);

    const saved = await saveCustomerImageToMongo(c, {
      dataUrl,
      originalFileName: fileName,
      visitorId,
      productType,
      prefix: 'cust'
    });

    if (!saved) {
      return res.status(400).json({
        error: 'Unsupported image format or image exceeds size limit.'
      });
    }

    return res.status(201).json({
      assetId: saved.assetId,
      imageUrl: saved.imageRef,
      fileName: saved.fileName,
      mimeType: saved.mimeType,
      sizeBytes: saved.sizeBytes
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/uploads/:assetId - streams customer uploaded image directly from MongoDB
router.get('/uploads/:assetId', async (req, res, next) => {
  try {
    const assetId = String(req.params.assetId || '').replace(/[^A-Za-z0-9_-]/g, '');
    if (!assetId) {
      return res.status(404).json({ error: 'Asset not found.' });
    }

    const { db } = await connectToDatabase();
    const c = getCollections(db);

    let asset = await c.customerImages.findOne({ assetId });
    if (!asset) {
      asset = await c.uploadedAssets.findOne({ assetId });
    }
    if (!asset) {
      const orderWithImg = await c.orders.findOne(
        { 'items.imageAssetId': assetId },
        { projection: { 'items.$': 1 } }
      );
      const matchedItem = orderWithImg?.items?.[0];
      if (matchedItem?.customerImage?.data) {
        asset = matchedItem.customerImage;
      }
    }

    if (!asset || !asset.data) {
      return res.status(404).json({ error: 'Uploaded asset not found.' });
    }

    const buffer = Buffer.isBuffer(asset.data)
      ? asset.data
      : Buffer.from(asset.data.buffer);

    res.setHeader('Content-Type', asset.mimeType || 'image/png');
    res.setHeader('Content-Disposition', `inline; filename="${asset.fileName || assetId}"`);
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.send(buffer);
  } catch (err) {
    next(err);
  }
});

// ==================== PRODUCTS & STORE CATALOG ====================

// GET /api/products
router.get('/products', async (_req, res, next) => {
  try {
    const { db } = await connectToDatabase();
    const c = getCollections(db);

    const [productDocs, addonDocs] = await Promise.all([
      c.products.find({ isActive: true }).sort({ sortOrder: 1, createdAt: 1 }).toArray(),
      c.pricingAddons.find({ isActive: true }).sort({ sortOrder: 1 }).toArray()
    ]);

    const formattedAll = productDocs.map(formatProductDoc);
    const products = formattedAll.filter(p => !p.isCustomOption);
    const customProducts = formattedAll.filter(p => p.isCustomOption);

    const pricingAddons = addonDocs.map(a => ({
      id: a.id,
      category: a.category,
      adminCategory: a.adminCategory || a.category,
      name: a.name,
      description: a.description || '',
      price: Number(a.price),
      isActive: Boolean(a.isActive),
      updatedAt: a.updatedAt
    }));

    const deliveryFeeAddon = pricingAddons.find(a => a.id === 'setting-delivery-fee');
    const freeThresholdAddon = pricingAddons.find(a => a.id === 'setting-free-delivery-threshold');

    return res.json({
      products,
      customProducts,
      pricingAddons,
      deliverySettings: {
        deliveryFee: deliveryFeeAddon ? deliveryFeeAddon.price : 49,
        freeDeliveryThreshold: freeThresholdAddon ? freeThresholdAddon.price : 499
      }
    });
  } catch (err) {
    next(err);
  }
});

// ==================== VISITOR TRACKING ====================

// POST /api/visitors/track
router.post('/visitors/track', async (req, res, next) => {
  try {
    const rawVisitorId = String(req.body?.visitorId || '').trim();
    const rawSessionId = String(req.body?.sessionId || '').trim();
    const rawPath = String(req.body?.path || '/').trim();

    if (!rawPath.startsWith('/') || rawPath.startsWith('/admin')) {
      return res.json({ tracked: false });
    }

    const visitorId = sanitizeVisitorId(rawVisitorId)
      || `vis_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const sessionId = sanitizeVisitorId(rawSessionId)
      || `ses_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const cleanPath = rawPath.slice(0, 200);
    const deviceType = detectDeviceType(req.body?.deviceType, req.headers['user-agent']);

    const { db } = await connectToDatabase();
    const c = getCollections(db);

    const now = new Date();
    const nowIso = now.toISOString();
    const dedupeThreshold = new Date(now.getTime() - 4000).toISOString();

    const recentSameHit = await c.visitorVisits.findOne({
      visitorId,
      sessionId,
      path: cleanPath,
      visitedAt: { $gte: dedupeThreshold }
    });

    if (recentSameHit) {
      return res.json({ tracked: true, visitorId, sessionId, deduped: true });
    }

    const [existingVisitor, existingSessionVisit] = await Promise.all([
      c.visitors.findOne({ visitorId }),
      c.visitorVisits.findOne({ visitorId, sessionId })
    ]);

    const applyUpdate = () => {
      const incrementSession = existingSessionVisit ? 0 : 1;
      return c.visitors.updateOne(
        { visitorId },
        {
          $set: {
            sessionId,
            deviceType,
            lastVisitAt: nowIso,
            lastPath: cleanPath
          },
          $inc: {
            totalVisits: incrementSession,
            pageViews: 1
          }
        }
      );
    };

    if (!existingVisitor) {
      try {
        await c.visitors.insertOne({
          visitorId,
          sessionId,
          deviceType,
          firstVisitAt: nowIso,
          lastVisitAt: nowIso,
          totalVisits: 1,
          pageViews: 1,
          lastPath: cleanPath
        });
      } catch (insertErr) {
        if (insertErr?.code === 11000) {
          await applyUpdate();
        } else {
          throw insertErr;
        }
      }
    } else {
      await applyUpdate();
    }

    await c.visitorVisits.insertOne({
      visitorId,
      sessionId,
      deviceType,
      path: cleanPath,
      visitedAt: nowIso
    });

    return res.status(201).json({ tracked: true, visitorId, sessionId });
  } catch (err) {
    next(err);
  }
});

// ==================== ORDERS ====================

// POST /api/orders
router.post('/orders', async (req, res, next) => {
  try {
    const {
      orderId: providedOrderId,
      customerDetails = {},
      items = [],
      totals = {},
      whatsappNumber = '919490878905',
      whatsappMessage = '',
      visitorId = '',
      customerId: providedCustomerId = '',
      saveProfile = true
    } = req.body || {};

    const idValidation = parseGuestIdentifiers({
      rawCustomerId: providedCustomerId,
      rawVisitorId: visitorId
    });
    if (idValidation.error) {
      return res.status(400).json({ error: idValidation.error });
    }

    const profileFields = buildProfileFields(customerDetails);
    const {
      name: customerName,
      phone,
      email,
      houseFlat,
      streetArea,
      landmark,
      address,
      city,
      state,
      pincode
    } = profileFields;
    const notes = String(customerDetails.notes || '').trim();

    if (!customerName || !phone || !address || !city || !state || !pincode) {
      return res.status(400).json({ error: 'Complete customer delivery details are required.' });
    }
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'Order must contain at least one item.' });
    }

    const { db } = await connectToDatabase();
    const c = getCollections(db);
    const sessionInfo = await resolveOptionalCustomerSession(req, c);

    let existingCustomer = await resolveCustomerRecord(c, {
      sessionInfo,
      customerId: idValidation.customerId,
      visitorId: idValidation.visitorId,
      allowVisitorFallback: !idValidation.customerId
    });

    if (!existingCustomer && idValidation.customerId && idValidation.visitorId && !sessionInfo) {
      const byVisitor = await c.customers.findOne({
        visitorId: idValidation.visitorId,
        status: { $ne: 'cleared' }
      });
      if (byVisitor && (!byVisitor.customerId || byVisitor.customerId === idValidation.customerId)) {
        existingCustomer = byVisitor;
      }
    }

    const shouldSaveProfile = saveProfile !== false;
    const resolvedCustomerId = shouldSaveProfile
      ? (existingCustomer?.customerId || idValidation.customerId || generateCustomerId())
      : (existingCustomer?.customerId || '');

    let orderId = String(providedOrderId || '').trim().replace(/[^A-Za-z0-9_-]/g, '');
    if (!orderId) {
      orderId = `ORD-${Math.floor(1000 + Math.random() * 9000)}`;
    }

    const existing = await c.orders.findOne({ orderId }, { projection: { _id: 1 } });
    if (existing) {
      orderId = `${orderId}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    }

    const now = new Date();
    const nowIso = now.toISOString();
    const { orderDate, orderTime } = formatLocalDateTime(now);

    const normalizedItems = [];
    let embeddedBytesBudget = 0;

    for (let idx = 0; idx < items.length; idx += 1) {
      const item = items[idx];
      const qty = Math.max(1, Number(item.quantity) || 1);
      const unitPrice = Math.max(0, Number(item.price) || 0);
      const lineTotal = unitPrice * qty;
      const rawImage = item.previewImage || item.image || '';

      let imageAssetId = '';
      let imageRef = String(rawImage).slice(0, 1000);
      let uploadedFileName = String(item.uploadedFileName || '');
      let customerImageEmbedded = null;

      if (typeof rawImage === 'string' && rawImage.startsWith('data:image/')) {
        const saved = await saveCustomerImageToMongo(c, {
          dataUrl: rawImage,
          originalFileName: uploadedFileName,
          visitorId,
          productType: item.productType || item.title,
          orderId,
          prefix: orderId
        });
        if (saved) {
          imageAssetId = saved.assetId;
          imageRef = saved.imageRef;
          uploadedFileName = saved.fileName;
          if (embeddedBytesBudget + saved.sizeBytes <= MAX_EMBEDDED_ORDER_IMAGE_BYTES) {
            embeddedBytesBudget += saved.sizeBytes;
            customerImageEmbedded = {
              assetId: saved.assetId,
              fileName: saved.fileName,
              mimeType: saved.mimeType,
              sizeBytes: saved.sizeBytes,
              data: saved.binaryData
            };
          }
        }
      } else if (typeof rawImage === 'string' && rawImage.startsWith('/api/uploads/')) {
        const refAssetId = rawImage.replace('/api/uploads/', '').replace(/[^A-Za-z0-9_-]/g, '');
        if (refAssetId) {
          const existingImg = await c.customerImages.findOne({ assetId: refAssetId });
          if (existingImg) {
            imageAssetId = existingImg.assetId;
            imageRef = `/api/uploads/${existingImg.assetId}`;
            uploadedFileName = existingImg.fileName || uploadedFileName;

            await c.customerImages.updateOne(
              { assetId: existingImg.assetId },
              { $set: { orderId } }
            );

            const imgSize = Number(existingImg.sizeBytes || 0);
            if (existingImg.data && embeddedBytesBudget + imgSize <= MAX_EMBEDDED_ORDER_IMAGE_BYTES) {
              embeddedBytesBudget += imgSize;
              customerImageEmbedded = {
                assetId: existingImg.assetId,
                fileName: existingImg.fileName,
                mimeType: existingImg.mimeType,
                sizeBytes: imgSize,
                data: existingImg.data
              };
            }
          }
        }
      }

      normalizedItems.push({
        id: `${orderId}-item-${idx + 1}`,
        productId: String(item.id || `item-${idx + 1}`),
        title: String(item.title || 'Product'),
        category: String(item.category || 'posters'),
        productType: String(
          item.productType || item.subCategory || (item.isCustom ? 'Custom Product' : item.category || 'Product')
        ),
        selectedSize: String(item.selectedSize || 'Standard'),
        quantity: qty,
        unitPrice,
        lineTotal,
        isCustom: Boolean(item.isCustom),
        customText: String(item.customText || ''),
        customDesign: String(item.customDesign || ''),
        customInstructions: String(item.customInstructions || ''),
        imageAssetId,
        imageRef,
        uploadedFileName,
        ...(customerImageEmbedded ? { customerImage: customerImageEmbedded } : {})
      });
    }

    const computedSubtotal = normalizedItems.reduce((sum, it) => sum + it.lineTotal, 0);
    const subtotal = Number.isFinite(Number(totals.subtotal)) ? Number(totals.subtotal) : computedSubtotal;
    const deliveryFee = Number.isFinite(Number(totals.delivery)) ? Number(totals.delivery) : 0;
    const totalAmount = Number.isFinite(Number(totals.total)) ? Number(totals.total) : subtotal + deliveryFee;
    const cleanWaNumber = String(whatsappNumber).replace(/[^0-9]/g, '');
    const whatsappReference = `WA-${orderId}`;
    const cleanVisitorId = idValidation.visitorId;

    await c.orders.insertOne({
      orderId,
      customerId: resolvedCustomerId,
      customerName,
      phone,
      email,
      houseFlat,
      streetArea,
      landmark,
      address,
      city,
      state,
      pincode,
      notes,
      subtotal,
      deliveryFee,
      totalAmount,
      status: 'New',
      whatsappNumber: cleanWaNumber,
      whatsappReference,
      whatsappMessage: String(whatsappMessage || ''),
      visitorId: cleanVisitorId,
      saveProfileRequested: shouldSaveProfile,
      orderDate,
      orderTime,
      createdAt: nowIso,
      updatedAt: nowIso,
      items: normalizedItems
    });

    // Save or update guest profile in MongoDB ONLY when customer chooses to save profile
    let savedCustomerDoc = null;
    if (shouldSaveProfile && resolvedCustomerId) {
      const nextAddresses = upsertDefaultAddressList(existingCustomer?.addresses, profileFields);
      const profileUpdate = {
        customerId: resolvedCustomerId,
        ...(cleanVisitorId ? { visitorId: cleanVisitorId } : {}),
        ...profileFields,
        addresses: nextAddresses,
        status: 'active',
        clearedAt: null,
        lastOrderAt: nowIso,
        lastActiveAt: nowIso,
        updatedAt: nowIso
      };

      if (existingCustomer) {
        await c.customers.updateOne(
          { _id: existingCustomer._id },
          {
            $set: {
              ...profileUpdate,
              createdAt: existingCustomer.createdAt || nowIso
            }
          }
        );
        savedCustomerDoc = await c.customers.findOne({ _id: existingCustomer._id });
      } else {
        await c.customers.insertOne({
          ...profileUpdate,
          customDesigns: [],
          isRegistered: false,
          passwordHash: null,
          visitCount: 1,
          createdAt: nowIso
        });
        savedCustomerDoc = await c.customers.findOne({ customerId: resolvedCustomerId });
      }
    } else if (existingCustomer) {
      // Existing returning customer chose not to overwrite profile on this order:
      // keep their saved profile untouched and only record last order timestamp.
      await c.customers.updateOne(
        { _id: existingCustomer._id },
        { $set: { lastOrderAt: nowIso, lastActiveAt: nowIso } }
      ).catch(() => {});
    }

    return res.status(201).json({
      orderId,
      status: 'New',
      whatsappReference,
      orderDate,
      orderTime,
      createdAt: nowIso,
      customerId: resolvedCustomerId || null,
      profileSaved: Boolean(shouldSaveProfile && savedCustomerDoc),
      customer: savedCustomerDoc ? formatCustomerProfile(savedCustomerDoc) : null
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/orders/track?ids=ORD-1234,ORD-5678
router.get('/orders/track', async (req, res, next) => {
  try {
    const rawIds = String(req.query.ids || '').trim();
    if (!rawIds) return res.json({ statuses: {} });

    const ids = rawIds
      .split(',')
      .map(s => s.trim())
      .filter(Boolean)
      .slice(0, 30);

    if (ids.length === 0) return res.json({ statuses: {} });

    const { db } = await connectToDatabase();
    const c = getCollections(db);

    const docs = await c.orders
      .find({ orderId: { $in: ids } }, { projection: { orderId: 1, status: 1, updatedAt: 1 } })
      .toArray();

    const statuses = {};
    for (const r of docs) {
      statuses[r.orderId] = {
        status: r.status,
        updatedAt: r.updatedAt
      };
    }
    return res.json({ statuses });
  } catch (err) {
    next(err);
  }
});

export default router;
