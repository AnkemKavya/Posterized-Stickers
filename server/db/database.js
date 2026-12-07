import { MongoClient } from 'mongodb';
import { ENV } from '../config/env.js';
import { hashPassword } from '../utils/crypto.js';
import {
  SEED_PRODUCTS,
  SEED_CUSTOM_PRODUCTS,
  SEED_PRICING_ADDONS,
  SEED_ORDERS
} from './seedData.js';

const globalState = globalThis.__posterizedMongo || (globalThis.__posterizedMongo = {
  clientPromise: null,
  initPromise: null,
  dbName: null
});

export function getCollections(db) {
  return {
    admins: db.collection('admins'),
    adminSessions: db.collection('admin_sessions'),
    adminActivities: db.collection('admin_activities'),
    customers: db.collection('customers'),
    customerSessions: db.collection('customer_sessions'),
    loginActivity: db.collection('login_activity'),
    visitors: db.collection('visitors'),
    visitorVisits: db.collection('visitor_visits'),
    wishlists: db.collection('wishlists'),
    carts: db.collection('carts'),
    products: db.collection('products'),
    pricingAddons: db.collection('pricing_addons'),
    priceHistory: db.collection('price_history'),
    orders: db.collection('orders'),
    customerImages: db.collection('customer_images'),
    uploadedAssets: db.collection('uploaded_assets')
  };
}

async function ensureIndexes(db) {
  const c = getCollections(db);
  await Promise.all([
    c.admins.createIndex({ usernameLower: 1 }, { unique: true }),
    c.admins.createIndex({ emailLower: 1 }, { unique: true }),
    c.adminSessions.createIndex({ tokenHash: 1 }, { unique: true }),
    c.adminSessions.createIndex({ adminId: 1 }),
    c.adminActivities.createIndex({ createdAt: -1 }),
    c.adminActivities.createIndex({ adminId: 1, createdAt: -1 }),
    c.customers.createIndex({ customerId: 1 }, { unique: true, sparse: true }),
    c.customers.createIndex({ emailLower: 1 }, { unique: true, sparse: true }),
    c.customers.createIndex({ visitorId: 1 }, { unique: true, sparse: true }),
    c.customers.createIndex({ isRegistered: 1, updatedAt: -1 }),
    c.customerSessions.createIndex({ tokenHash: 1 }, { unique: true }),
    c.customerSessions.createIndex({ customerId: 1 }),
    c.loginActivity.createIndex({ accountType: 1, loginAt: -1 }),
    c.visitors.createIndex({ visitorId: 1 }, { unique: true }),
    c.visitors.createIndex({ lastVisitAt: -1 }),
    c.visitorVisits.createIndex({ visitedAt: -1 }),
    c.visitorVisits.createIndex({ visitorId: 1, sessionId: 1, path: 1, visitedAt: -1 }),
    c.wishlists.createIndex({ visitorId: 1 }, { unique: true, sparse: true }),
    c.wishlists.createIndex({ customerId: 1 }, { sparse: true }),
    c.carts.createIndex({ visitorId: 1 }, { unique: true, sparse: true }),
    c.carts.createIndex({ customerId: 1 }, { sparse: true }),
    c.products.createIndex({ id: 1 }, { unique: true }),
    c.products.createIndex({ isActive: 1, isCustomOption: 1, sortOrder: 1 }),
    c.pricingAddons.createIndex({ id: 1 }, { unique: true }),
    c.priceHistory.createIndex({ updatedAt: -1 }),
    c.priceHistory.createIndex({ productId: 1 }),
    c.orders.createIndex({ orderId: 1 }, { unique: true }),
    c.orders.createIndex({ customerId: 1, createdAt: -1 }),
    c.orders.createIndex({ createdAt: -1 }),
    c.orders.createIndex({ status: 1, orderDate: -1 }),
    c.customerImages.createIndex({ assetId: 1 }, { unique: true }),
    c.customerImages.createIndex({ orderId: 1 }),
    c.customerImages.createIndex({ createdAt: -1 }),
    c.uploadedAssets.createIndex({ assetId: 1 }, { unique: true })
  ]);
}

function toProductDocument(item, sortOrder, nowIso) {
  return {
    id: item.id,
    title: item.title,
    category: item.category,
    subCategory: item.subCategory || '',
    adminCategory: item.adminCategory || 'Posters',
    theme: item.theme || '',
    space: item.space || '',
    price: Number(item.price),
    originalPrice: item.originalPrice !== null && item.originalPrice !== undefined ? Number(item.originalPrice) : null,
    isActive: item.isActive !== undefined ? Boolean(item.isActive) : true,
    isNew: Boolean(item.isNew),
    isBestSeller: Boolean(item.isBestSeller),
    isTrending: Boolean(item.isTrending),
    isCustomOption: Boolean(item.isCustomOption),
    stock: Number(item.stock ?? 25),
    rating: Number(item.rating ?? 4.8),
    reviewCount: Number(item.reviewCount ?? 0),
    orientation: item.orientation || 'Portrait',
    image: item.image,
    gallery: Array.isArray(item.gallery) ? item.gallery : [],
    description: item.description || '',
    features: Array.isArray(item.features) ? item.features : [],
    tags: Array.isArray(item.tags) ? item.tags : [],
    sizes: (item.sizes || []).map((sz, idx) => ({
      id: sz.id || `${item.id}-sz-${idx + 1}`,
      name: sz.name,
      dimensions: sz.dimensions || '',
      price: Number(sz.price)
    })),
    sortOrder,
    createdAt: nowIso,
    updatedAt: nowIso
  };
}

export async function seedDatabase(db, options = {}) {
  const {
    upsertMissingProducts = false,
    resetPrices = false,
    seedOrders = true
  } = options;

  const c = getCollections(db);
  const nowIso = new Date().toISOString();
  const summary = {
    adminCreated: false,
    productsInserted: 0,
    productsUpdated: 0,
    addonsInserted: 0,
    addonsUpdated: 0,
    ordersInserted: 0
  };

  // 1. Seed initial admin if admins collection is empty
  const adminCount = await c.admins.countDocuments();
  if (adminCount === 0) {
    const { username, email, name, password } = ENV.ADMIN_SEED;
    await c.admins.insertOne({
      username,
      usernameLower: username.toLowerCase(),
      email,
      emailLower: email.toLowerCase(),
      name,
      passwordHash: hashPassword(password),
      role: 'admin',
      isActive: true,
      createdAt: nowIso,
      updatedAt: nowIso
    });
    summary.adminCreated = true;
  }

  // 2. Seed products & custom studio products
  const allSeedItems = [...SEED_PRODUCTS, ...SEED_CUSTOM_PRODUCTS];
  const existingProductCount = await c.products.countDocuments();

  if (existingProductCount === 0) {
    const docs = allSeedItems.map((item, idx) => toProductDocument(item, idx, nowIso));
    if (docs.length > 0) {
      await c.products.insertMany(docs);
      summary.productsInserted = docs.length;
    }
  } else if (upsertMissingProducts || resetPrices) {
    for (let idx = 0; idx < allSeedItems.length; idx += 1) {
      const item = allSeedItems[idx];
      const existing = await c.products.findOne({ id: item.id });
      if (!existing) {
        await c.products.insertOne(toProductDocument(item, idx, nowIso));
        summary.productsInserted += 1;
      } else if (resetPrices) {
        const freshDoc = toProductDocument(item, idx, nowIso);
        await c.products.updateOne(
          { id: item.id },
          {
            $set: {
              price: freshDoc.price,
              originalPrice: freshDoc.originalPrice,
              sizes: freshDoc.sizes,
              updatedAt: nowIso
            }
          }
        );
        summary.productsUpdated += 1;
      }
    }
  }

  // 3. Seed customization & add-on pricing
  const existingAddonsCount = await c.pricingAddons.countDocuments();
  if (existingAddonsCount === 0) {
    const addonDocs = SEED_PRICING_ADDONS.map((addon, idx) => ({
      id: addon.id,
      category: addon.category,
      adminCategory: addon.adminCategory || addon.category,
      name: addon.name,
      description: addon.description || '',
      price: Number(addon.price),
      isActive: addon.isActive !== undefined ? Boolean(addon.isActive) : true,
      sortOrder: idx,
      updatedAt: nowIso
    }));
    if (addonDocs.length > 0) {
      await c.pricingAddons.insertMany(addonDocs);
      summary.addonsInserted = addonDocs.length;
    }
  } else if (upsertMissingProducts || resetPrices) {
    for (let idx = 0; idx < SEED_PRICING_ADDONS.length; idx += 1) {
      const addon = SEED_PRICING_ADDONS[idx];
      const existing = await c.pricingAddons.findOne({ id: addon.id });
      if (!existing) {
        await c.pricingAddons.insertOne({
          id: addon.id,
          category: addon.category,
          adminCategory: addon.adminCategory || addon.category,
          name: addon.name,
          description: addon.description || '',
          price: Number(addon.price),
          isActive: Boolean(addon.isActive),
          sortOrder: idx,
          updatedAt: nowIso
        });
        summary.addonsInserted += 1;
      } else if (resetPrices) {
        await c.pricingAddons.updateOne(
          { id: addon.id },
          { $set: { price: Number(addon.price), updatedAt: nowIso } }
        );
        summary.addonsUpdated += 1;
      }
    }
  }

  // 4. Seed initial WhatsApp order requests if orders collection is empty
  if (seedOrders) {
    const existingOrdersCount = await c.orders.countDocuments();
    if (existingOrdersCount === 0 && SEED_ORDERS.length > 0) {
      const orderDocs = SEED_ORDERS.map(ord => ({
        ...ord,
        items: (ord.items || []).map((item, idx) => ({
          id: `${ord.orderId}-item-${idx + 1}`,
          ...item
        }))
      }));
      await c.orders.insertMany(orderDocs);
      summary.ordersInserted = orderDocs.length;
    }
  }

  return summary;
}

export async function connectToDatabase(options = {}) {
  const uri = options.uri || ENV.MONGODB_URI;
  const dbName = options.dbName || ENV.MONGODB_DB_NAME;

  if (!uri) {
    throw new Error(
      'MONGODB_URI is not configured. Please set MONGODB_URI in your .env file or Vercel Environment Variables.'
    );
  }

  if (globalState.dbName && globalState.dbName !== dbName) {
    globalState.clientPromise = null;
    globalState.initPromise = null;
  }
  globalState.dbName = dbName;

  if (!globalState.clientPromise) {
    const client = new MongoClient(uri, {
      maxPoolSize: 10,
      serverSelectionTimeoutMS: 10000
    });
    globalState.clientPromise = client.connect().catch(err => {
      globalState.clientPromise = null;
      throw err;
    });
  }

  const client = await globalState.clientPromise;
  const db = client.db(dbName);

  if (!globalState.initPromise) {
    globalState.initPromise = (async () => {
      await ensureIndexes(db);
      if (!options.skipAutoSeed) {
        await seedDatabase(db, { seedOrders: true });
      }
    })().catch(err => {
      globalState.initPromise = null;
      throw err;
    });
  }

  await globalState.initPromise;
  return { client, db };
}

export async function closeDatabaseConnection() {
  if (globalState.clientPromise) {
    const client = await globalState.clientPromise;
    await client.close();
  }
  globalState.clientPromise = null;
  globalState.initPromise = null;
  globalState.dbName = null;
}

export function formatProductDoc(doc) {
  if (!doc) return null;
  return {
    id: doc.id,
    title: doc.title,
    category: doc.category,
    subCategory: doc.subCategory || '',
    adminCategory: doc.adminCategory || 'Posters',
    theme: doc.theme || '',
    space: doc.space || '',
    price: Number(doc.price),
    originalPrice: doc.originalPrice !== null && doc.originalPrice !== undefined ? Number(doc.originalPrice) : null,
    isActive: Boolean(doc.isActive),
    isNew: Boolean(doc.isNew),
    isBestSeller: Boolean(doc.isBestSeller),
    isTrending: Boolean(doc.isTrending),
    isCustomOption: Boolean(doc.isCustomOption),
    stock: Number(doc.stock ?? 25),
    rating: Number(doc.rating ?? 4.8),
    reviewCount: Number(doc.reviewCount ?? 0),
    orientation: doc.orientation || 'Portrait',
    image: doc.image,
    gallery: Array.isArray(doc.gallery) ? doc.gallery : [],
    description: doc.description || '',
    features: Array.isArray(doc.features) ? doc.features : [],
    tags: Array.isArray(doc.tags) ? doc.tags : [],
    sizes: (doc.sizes || []).map((s, idx) => ({
      id: s.id || `${doc.id}-sz-${idx + 1}`,
      name: s.name,
      dimensions: s.dimensions || '',
      price: Number(s.price)
    })),
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt
  };
}

export function formatOrderDoc(doc) {
  if (!doc) return null;
  return {
    id: String(doc._id || doc.orderId),
    orderId: doc.orderId,
    customerId: doc.customerId || '',
    customerName: doc.customerName,
    phone: doc.phone,
    email: doc.email || '',
    address: doc.address,
    city: doc.city,
    state: doc.state,
    pincode: doc.pincode,
    notes: doc.notes || '',
    subtotal: Number(doc.subtotal),
    deliveryFee: Number(doc.deliveryFee || 0),
    totalAmount: Number(doc.totalAmount),
    status: doc.status,
    whatsappNumber: doc.whatsappNumber || '',
    whatsappReference: doc.whatsappReference || '',
    whatsappMessage: doc.whatsappMessage || '',
    orderDate: doc.orderDate,
    orderTime: doc.orderTime,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
    items: (doc.items || []).map((item, idx) => ({
      id: item.id || `${doc.orderId}-item-${idx + 1}`,
      productId: item.productId,
      title: item.title,
      category: item.category || '',
      productType: item.productType || '',
      selectedSize: item.selectedSize || '',
      quantity: Number(item.quantity),
      unitPrice: Number(item.unitPrice),
      lineTotal: Number(item.lineTotal),
      isCustom: Boolean(item.isCustom),
      customText: item.customText || '',
      customDesign: item.customDesign || '',
      customInstructions: item.customInstructions || '',
      imageAssetId: item.imageAssetId || item.customerImage?.assetId || '',
      imageRef: item.imageRef || '',
      uploadedFileName: item.uploadedFileName || item.customerImage?.fileName || '',
      imageMimeType: item.customerImage?.mimeType || '',
      imageSizeBytes: Number(item.customerImage?.sizeBytes || 0)
    }))
  };
}
