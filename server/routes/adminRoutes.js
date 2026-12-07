import express from 'express';
import {
  connectToDatabase,
  getCollections,
  formatProductDoc,
  formatOrderDoc
} from '../db/database.js';
import { requireAdminAuth } from '../middleware/auth.js';
import { logAdminActivity } from '../utils/adminActivity.js';

const router = express.Router();

// Protect every endpoint under /api/admin/*
router.use(requireAdminAuth);

const VALID_ORDER_STATUSES = [
  'New',
  'Confirmed',
  'Processing',
  'Ready',
  'Completed',
  'Cancelled'
];

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function getTimeBoundaries() {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfWeek = new Date(startOfToday);
  startOfWeek.setDate(startOfToday.getDate() - startOfToday.getDay());
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const activeCutoff = new Date(now.getTime() - 15 * 60 * 1000);

  return {
    todayIso: startOfToday.toISOString(),
    weekIso: startOfWeek.toISOString(),
    monthIso: startOfMonth.toISOString(),
    activeCutoffIso: activeCutoff.toISOString()
  };
}

// GET /api/admin/dashboard
router.get('/dashboard', async (_req, res, next) => {
  try {
    const { db } = await connectToDatabase();
    const c = getCollections(db);
    const { todayIso, weekIso, monthIso, activeCutoffIso } = getTimeBoundaries();

    const [
      totalVisitors,
      visitorAgg,
      todayIds,
      weekIds,
      monthIds,
      activeVisitors,
      registeredUsers,
      activeCustomerUsers,
      savedCustomerProfilesCount,
      wishlistsAgg,
      totalOrders,
      pendingOrders,
      completedOrders,
      cancelledOrders,
      revenueAgg,
      customerLogins,
      savedCustomersDocs,
      anonymousVisitors,
      adminLogins,
      adminActivitiesDocs,
      deviceBreakdownAgg,
      recentOrderDocs,
      recentPriceChangeDocs
    ] = await Promise.all([
      c.visitors.countDocuments(),
      c.visitors.aggregate([
        {
          $group: {
            _id: null,
            totalVisits: { $sum: '$totalVisits' },
            totalPageViews: { $sum: '$pageViews' }
          }
        }
      ]).toArray(),
      c.visitorVisits.distinct('visitorId', { visitedAt: { $gte: todayIso } }),
      c.visitorVisits.distinct('visitorId', { visitedAt: { $gte: weekIso } }),
      c.visitorVisits.distinct('visitorId', { visitedAt: { $gte: monthIso } }),
      c.visitors.countDocuments({ lastVisitAt: { $gte: activeCutoffIso } }),
      c.customers.countDocuments({ isRegistered: true }),
      c.customers.countDocuments({ isRegistered: true, lastActiveAt: { $gte: activeCutoffIso } }),
      c.customers.countDocuments({ $or: [{ name: { $ne: '' } }, { phone: { $ne: '' } }] }),
      c.wishlists.aggregate([
        {
          $group: {
            _id: null,
            wishlistDocs: { $sum: 1 },
            totalWishlistedItems: { $sum: { $size: { $ifNull: ['$productIds', []] } } }
          }
        }
      ]).toArray(),
      c.orders.countDocuments(),
      c.orders.countDocuments({ status: { $in: ['New', 'Confirmed', 'Processing', 'Ready'] } }),
      c.orders.countDocuments({ status: 'Completed' }),
      c.orders.countDocuments({ status: 'Cancelled' }),
      c.orders.aggregate([
        { $match: { status: { $ne: 'Cancelled' } } },
        { $group: { _id: null, total: { $sum: '$totalAmount' } } }
      ]).toArray(),
      c.loginActivity
        .find({ accountType: 'customer' })
        .sort({ loginAt: -1 })
        .limit(50)
        .toArray(),
      c.customers
        .find(
          { $or: [{ name: { $ne: '' } }, { phone: { $ne: '' } }, { email: { $ne: '' } }] },
          { projection: { passwordHash: 0 } }
        )
        .sort({ updatedAt: -1 })
        .limit(50)
        .toArray(),
      c.visitors
        .find({})
        .sort({ lastVisitAt: -1 })
        .limit(50)
        .toArray(),
      c.loginActivity
        .find({ accountType: 'admin' })
        .sort({ loginAt: -1 })
        .limit(20)
        .toArray(),
      c.adminActivities
        .find({})
        .sort({ createdAt: -1 })
        .limit(60)
        .toArray(),
      c.visitors.aggregate([
        { $group: { _id: '$deviceType', count: { $sum: 1 } } },
        { $sort: { count: -1 } }
      ]).toArray(),
      c.orders.find({}, { projection: { 'items.customerImage.data': 0 } }).sort({ createdAt: -1 }).limit(5).toArray(),
      c.priceHistory.find({}).sort({ updatedAt: -1, _id: -1 }).limit(6).toArray()
    ]);

    const totalVisits = visitorAgg[0]?.totalVisits || 0;
    const totalPageViews = visitorAgg[0]?.totalPageViews || 0;
    const totalRevenue = Number(revenueAgg[0]?.total || 0);
    const totalWishlists = Number(wishlistsAgg[0]?.wishlistDocs || 0);
    const totalWishlistedItems = Number(wishlistsAgg[0]?.totalWishlistedItems || 0);

    return res.json({
      stats: {
        totalVisitors,
        totalVisits,
        totalPageViews,
        todayVisitors: todayIds.length,
        weekVisitors: weekIds.length,
        monthVisitors: monthIds.length,
        registeredUsers,
        savedCustomerProfiles: savedCustomerProfilesCount,
        totalWishlists,
        totalWishlistedItems,
        activeUsers: activeVisitors + activeCustomerUsers,
        activeVisitors,
        activeCustomerUsers,
        totalOrders,
        pendingOrders,
        completedOrders,
        cancelledOrders,
        totalRevenue
      },
      userActivity: customerLogins.map(row => ({
        id: String(row._id),
        accountId: row.accountId,
        userName: row.userName,
        email: row.email || '',
        phone: row.phone || '',
        loginAt: row.loginAt,
        lastActiveAt: row.lastActiveAt,
        visitCount: Number(row.visitCount || 1)
      })),
      savedCustomers: savedCustomersDocs.map(cust => ({
        id: String(cust._id),
        customerId: cust.customerId || '',
        visitorId: cust.visitorId || '',
        name: cust.name || '',
        phone: cust.phone || '',
        email: cust.email || '',
        city: cust.city || '',
        state: cust.state || '',
        isRegistered: Boolean(cust.isRegistered),
        addressesCount: Array.isArray(cust.addresses) ? cust.addresses.length : 0,
        customDesignsCount: Array.isArray(cust.customDesigns) ? cust.customDesigns.length : 0,
        lastActiveAt: cust.lastActiveAt || cust.updatedAt,
        lastOrderAt: cust.lastOrderAt || '',
        createdAt: cust.createdAt || '',
        updatedAt: cust.updatedAt
      })),
      anonymousVisitors: anonymousVisitors.map(v => ({
        visitorId: v.visitorId,
        deviceType: v.deviceType,
        firstVisitAt: v.firstVisitAt,
        lastVisitAt: v.lastVisitAt,
        totalVisits: Number(v.totalVisits || 1),
        pageViews: Number(v.pageViews || 1),
        lastPath: v.lastPath || '/'
      })),
      adminLogins: adminLogins.map(row => ({
        id: String(row._id),
        userName: row.userName,
        email: row.email || '',
        loginAt: row.loginAt,
        lastActiveAt: row.lastActiveAt,
        visitCount: Number(row.visitCount || 1)
      })),
      adminActivities: adminActivitiesDocs.map(act => ({
        id: String(act._id),
        adminId: act.adminId || '',
        adminName: act.adminName || 'Administrator',
        adminEmail: act.adminEmail || '',
        action: act.action,
        category: act.category || 'general',
        targetType: act.targetType || '',
        targetId: act.targetId || '',
        summary: act.summary || act.action,
        createdAt: act.createdAt
      })),
      deviceBreakdown: deviceBreakdownAgg.map(d => ({
        deviceType: d._id || 'Desktop',
        count: Number(d.count || 0)
      })),
      recentOrders: recentOrderDocs.map(formatOrderDoc),
      recentPriceChanges: recentPriceChangeDocs.map(h => ({
        id: String(h._id),
        productId: h.productId,
        productTitle: h.productTitle,
        sizeName: h.sizeName || '',
        targetType: h.targetType || 'product',
        oldPrice: Number(h.oldPrice),
        newPrice: Number(h.newPrice),
        updatedByAdminName: h.updatedByAdminName,
        updatedAt: h.updatedAt
      }))
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/admin/activities
router.get('/activities', async (_req, res, next) => {
  try {
    const { db } = await connectToDatabase();
    const c = getCollections(db);

    const docs = await c.adminActivities
      .find({})
      .sort({ createdAt: -1 })
      .limit(100)
      .toArray();

    return res.json({
      activities: docs.map(act => ({
        id: String(act._id),
        adminId: act.adminId || '',
        adminName: act.adminName || 'Administrator',
        adminEmail: act.adminEmail || '',
        action: act.action,
        category: act.category || 'general',
        targetType: act.targetType || '',
        targetId: act.targetId || '',
        summary: act.summary || act.action,
        metadata: act.metadata || {},
        createdAt: act.createdAt
      }))
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/admin/orders
router.get('/orders', async (req, res, next) => {
  try {
    const { db } = await connectToDatabase();
    const c = getCollections(db);

    const q = String(req.query.q || '').trim();
    const status = String(req.query.status || '').trim();
    const dateFrom = String(req.query.dateFrom || '').trim();
    const dateTo = String(req.query.dateTo || '').trim();
    const sortDir = req.query.sort === 'oldest' ? 1 : -1;

    const filter = {};
    if (q) {
      const regex = new RegExp(escapeRegex(q), 'i');
      filter.$or = [
        { orderId: regex },
        { customerName: regex },
        { phone: regex },
        { whatsappReference: regex }
      ];
    }

    if (status && status !== 'All' && VALID_ORDER_STATUSES.includes(status)) {
      filter.status = status;
    }

    if (dateFrom || dateTo) {
      filter.orderDate = {};
      if (dateFrom) filter.orderDate.$gte = dateFrom;
      if (dateTo) filter.orderDate.$lte = dateTo;
    }

    const [orderDocs, statusAgg] = await Promise.all([
      c.orders
        .find(filter, { projection: { 'items.customerImage.data': 0 } })
        .sort({ createdAt: sortDir, _id: sortDir })
        .toArray(),
      c.orders.aggregate([
        { $group: { _id: '$status', count: { $sum: 1 } } }
      ]).toArray()
    ]);

    const statusCounts = {
      All: 0,
      New: 0,
      Confirmed: 0,
      Processing: 0,
      Ready: 0,
      Completed: 0,
      Cancelled: 0
    };
    for (const row of statusAgg) {
      if (row._id && statusCounts[row._id] !== undefined) {
        statusCounts[row._id] = Number(row.count);
      }
      statusCounts.All += Number(row.count);
    }

    return res.json({
      orders: orderDocs.map(formatOrderDoc),
      statusCounts
    });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/admin/orders/:orderId/status
router.patch('/orders/:orderId/status', async (req, res, next) => {
  try {
    const { orderId } = req.params;
    const nextStatus = String(req.body?.status || '').trim();

    if (!VALID_ORDER_STATUSES.includes(nextStatus)) {
      return res.status(400).json({
        error: `Invalid order status. Allowed: ${VALID_ORDER_STATUSES.join(', ')}`
      });
    }

    const { db } = await connectToDatabase();
    const c = getCollections(db);
    const existing = await c.orders.findOne(
      { orderId },
      { projection: { status: 1 } }
    );
    if (!existing) {
      return res.status(404).json({ error: 'Order not found.' });
    }

    const nowIso = new Date().toISOString();
    const updated = await c.orders.findOneAndUpdate(
      { orderId },
      { $set: { status: nextStatus, updatedAt: nowIso } },
      { returnDocument: 'after', projection: { 'items.customerImage.data': 0 } }
    );

    await logAdminActivity(db, {
      admin: req.admin,
      action: 'ORDER_STATUS_UPDATED',
      category: 'orders',
      targetType: 'order',
      targetId: orderId,
      summary: `Order ${orderId} status changed from "${existing.status}" to "${nextStatus}"`,
      metadata: { oldStatus: existing.status, newStatus: nextStatus }
    });

    return res.json({ order: formatOrderDoc(updated) });
  } catch (err) {
    next(err);
  }
});

// GET /api/admin/products
router.get('/products', async (_req, res, next) => {
  try {
    const { db } = await connectToDatabase();
    const c = getCollections(db);

    const [productDocs, addonDocs, historyDocs] = await Promise.all([
      c.products.find({}).sort({ sortOrder: 1, createdAt: 1 }).toArray(),
      c.pricingAddons.find({}).sort({ sortOrder: 1 }).toArray(),
      c.priceHistory.find({}).sort({ updatedAt: -1, _id: -1 }).limit(60).toArray()
    ]);

    return res.json({
      products: productDocs.map(formatProductDoc),
      addons: addonDocs.map(a => ({
        id: a.id,
        category: a.category,
        adminCategory: a.adminCategory || a.category,
        name: a.name,
        description: a.description || '',
        price: Number(a.price),
        isActive: Boolean(a.isActive),
        updatedAt: a.updatedAt
      })),
      priceHistory: historyDocs.map(h => ({
        id: String(h._id),
        productId: h.productId,
        productTitle: h.productTitle,
        sizeName: h.sizeName || '',
        targetType: h.targetType || 'product',
        oldPrice: Number(h.oldPrice),
        newPrice: Number(h.newPrice),
        updatedByAdminId: h.updatedByAdminId,
        updatedByAdminName: h.updatedByAdminName,
        updatedAt: h.updatedAt
      }))
    });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/admin/products/:id/price
router.patch('/products/:id/price', async (req, res, next) => {
  try {
    const { id } = req.params;
    const { price, originalPrice, sizes } = req.body || {};

    const { db } = await connectToDatabase();
    const c = getCollections(db);

    const productDoc = await c.products.findOne({ id });
    if (!productDoc) {
      return res.status(404).json({ error: 'Product not found.' });
    }

    const parsedPrice = price !== undefined ? Number(price) : Number(productDoc.price);
    if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
      return res.status(400).json({ error: 'Price must be a valid non-negative number.' });
    }

    let parsedOriginalPrice =
      productDoc.originalPrice !== null && productDoc.originalPrice !== undefined
        ? Number(productDoc.originalPrice)
        : null;
    if (originalPrice !== undefined) {
      if (originalPrice === null || originalPrice === '') {
        parsedOriginalPrice = null;
      } else {
        const val = Number(originalPrice);
        if (!Number.isFinite(val) || val < 0) {
          return res.status(400).json({ error: 'Original price must be a valid non-negative number.' });
        }
        parsedOriginalPrice = val;
      }
    }

    if (sizes !== undefined && !Array.isArray(sizes)) {
      return res.status(400).json({ error: 'Sizes must be an array.' });
    }

    const nowIso = new Date().toISOString();
    const historyEntries = [];

    const oldBasePrice = Number(productDoc.price);
    if (oldBasePrice !== parsedPrice) {
      historyEntries.push({
        productId: id,
        productTitle: productDoc.title,
        sizeName: 'Base Price',
        targetType: 'product',
        oldPrice: oldBasePrice,
        newPrice: parsedPrice,
        updatedByAdminId: req.admin.id,
        updatedByAdminName: req.admin.name,
        updatedAt: nowIso
      });
    }

    const existingSizes = Array.isArray(productDoc.sizes) ? productDoc.sizes : [];
    const nextSizes = existingSizes.map(existingSz => {
      if (!Array.isArray(sizes)) return existingSz;
      const updateMatch = sizes.find(
        s => (s.id && s.id === existingSz.id) || s.name === existingSz.name
      );
      if (!updateMatch) return existingSz;

      const nextSizePrice = Number(updateMatch.price);
      if (!Number.isFinite(nextSizePrice) || nextSizePrice < 0) {
        throw new Error(`Invalid price for size ${existingSz.name}`);
      }

      const oldSizePrice = Number(existingSz.price);
      if (oldSizePrice !== nextSizePrice) {
        historyEntries.push({
          productId: id,
          productTitle: productDoc.title,
          sizeName: existingSz.name,
          targetType: 'product',
          oldPrice: oldSizePrice,
          newPrice: nextSizePrice,
          updatedByAdminId: req.admin.id,
          updatedByAdminName: req.admin.name,
          updatedAt: nowIso
        });
      }

      return { ...existingSz, price: nextSizePrice };
    });

    const updated = await c.products.findOneAndUpdate(
      { id },
      {
        $set: {
          price: parsedPrice,
          originalPrice: parsedOriginalPrice,
          sizes: nextSizes,
          updatedAt: nowIso
        }
      },
      { returnDocument: 'after' }
    );

    if (historyEntries.length > 0) {
      await c.priceHistory.insertMany(historyEntries);
      await logAdminActivity(db, {
        admin: req.admin,
        action: 'PRODUCT_PRICE_UPDATED',
        category: 'pricing',
        targetType: 'product',
        targetId: id,
        summary: `Updated pricing for "${productDoc.title}" (${historyEntries.map(h => `${h.sizeName}: ₹${h.oldPrice} → ₹${h.newPrice}`).join(', ')})`,
        metadata: { changes: historyEntries.length }
      });
    }

    return res.json({ product: formatProductDoc(updated) });
  } catch (err) {
    if (err.message?.startsWith('Invalid price for size')) {
      return res.status(400).json({ error: err.message });
    }
    next(err);
  }
});

// PATCH /api/admin/products/:id/status
router.patch('/products/:id/status', async (req, res, next) => {
  try {
    const { id } = req.params;
    const { isActive } = req.body || {};

    if (typeof isActive !== 'boolean') {
      return res.status(400).json({ error: 'isActive boolean field is required.' });
    }

    const { db } = await connectToDatabase();
    const c = getCollections(db);
    const nowIso = new Date().toISOString();

    const updated = await c.products.findOneAndUpdate(
      { id },
      { $set: { isActive, updatedAt: nowIso } },
      { returnDocument: 'after' }
    );

    if (!updated) {
      return res.status(404).json({ error: 'Product not found.' });
    }

    await logAdminActivity(db, {
      admin: req.admin,
      action: isActive ? 'PRODUCT_ACTIVATED' : 'PRODUCT_DEACTIVATED',
      category: 'catalog',
      targetType: 'product',
      targetId: id,
      summary: `${isActive ? 'Activated' : 'Deactivated'} product "${updated.title}"`
    });

    return res.json({ product: formatProductDoc(updated) });
  } catch (err) {
    next(err);
  }
});

// POST /api/admin/products
router.post('/products', async (req, res, next) => {
  try {
    const {
      title,
      adminCategory = 'Posters',
      category = 'posters',
      subCategory = 'Single Posters',
      theme = 'Aesthetic',
      space = 'Bedroom',
      price,
      originalPrice = null,
      image = 'https://images.unsplash.com/photo-1579783900882-c0d3dad7b119?w=700&auto=format&fit=crop&q=80',
      description = '',
      sizes = []
    } = req.body || {};

    const cleanTitle = String(title || '').trim();
    const numericPrice = Number(price);
    if (!cleanTitle || !Number.isFinite(numericPrice) || numericPrice < 0) {
      return res.status(400).json({ error: 'Valid product title and non-negative price are required.' });
    }

    const slug = cleanTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 32);
    const id = `${slug || 'product'}-${Date.now().toString(36)}`;
    const nowIso = new Date().toISOString();

    const { db } = await connectToDatabase();
    const c = getCollections(db);

    const lastProduct = await c.products
      .find({}, { projection: { sortOrder: 1 } })
      .sort({ sortOrder: -1 })
      .limit(1)
      .toArray();
    const nextSortOrder = (lastProduct[0]?.sortOrder ?? 0) + 1;

    const validSizes = Array.isArray(sizes) && sizes.length > 0
      ? sizes.map((sz, idx) => ({
          id: `${id}-sz-${idx + 1}`,
          name: String(sz.name || 'Standard'),
          dimensions: String(sz.dimensions || ''),
          price: Number.isFinite(Number(sz.price)) ? Number(sz.price) : numericPrice
        }))
      : [{ id: `${id}-sz-1`, name: 'Standard', dimensions: 'Standard format', price: numericPrice }];

    const doc = {
      id,
      title: cleanTitle,
      category: String(category),
      subCategory: String(subCategory || adminCategory),
      adminCategory: String(adminCategory),
      theme: String(theme),
      space: String(space),
      price: numericPrice,
      originalPrice: originalPrice !== null && originalPrice !== '' ? Number(originalPrice) : null,
      isActive: true,
      isNew: true,
      isBestSeller: false,
      isTrending: false,
      isCustomOption: false,
      stock: 25,
      rating: 4.9,
      reviewCount: 0,
      orientation: 'Portrait',
      image: String(image),
      gallery: [],
      description: String(description),
      features: [],
      tags: [String(adminCategory).toLowerCase(), String(theme).toLowerCase()],
      sizes: validSizes,
      sortOrder: nextSortOrder,
      createdAt: nowIso,
      updatedAt: nowIso
    };

    await c.products.insertOne(doc);
    await c.priceHistory.insertOne({
      productId: id,
      productTitle: cleanTitle,
      sizeName: 'Created',
      targetType: 'product',
      oldPrice: 0,
      newPrice: numericPrice,
      updatedByAdminId: req.admin.id,
      updatedByAdminName: req.admin.name,
      updatedAt: nowIso
    });

    await logAdminActivity(db, {
      admin: req.admin,
      action: 'PRODUCT_CREATED',
      category: 'catalog',
      targetType: 'product',
      targetId: id,
      summary: `Added new product "${cleanTitle}" (${adminCategory}) at ₹${numericPrice}`
    });

    return res.status(201).json({ product: formatProductDoc(doc) });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/admin/addons/:id
router.patch('/addons/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    const { price, isActive } = req.body || {};

    const { db } = await connectToDatabase();
    const c = getCollections(db);

    const addonDoc = await c.pricingAddons.findOne({ id });
    if (!addonDoc) {
      return res.status(404).json({ error: 'Pricing option not found.' });
    }

    const nextPrice = price !== undefined ? Number(price) : Number(addonDoc.price);
    if (!Number.isFinite(nextPrice) || nextPrice < 0) {
      return res.status(400).json({ error: 'Price must be a valid non-negative number.' });
    }

    const nextActive = typeof isActive === 'boolean' ? isActive : Boolean(addonDoc.isActive);
    const nowIso = new Date().toISOString();
    const oldPrice = Number(addonDoc.price);

    const updated = await c.pricingAddons.findOneAndUpdate(
      { id },
      { $set: { price: nextPrice, isActive: nextActive, updatedAt: nowIso } },
      { returnDocument: 'after' }
    );

    if (oldPrice !== nextPrice) {
      await c.priceHistory.insertOne({
        productId: id,
        productTitle: addonDoc.name,
        sizeName: addonDoc.category,
        targetType: 'addon',
        oldPrice,
        newPrice: nextPrice,
        updatedByAdminId: req.admin.id,
        updatedByAdminName: req.admin.name,
        updatedAt: nowIso
      });
    }

    await logAdminActivity(db, {
      admin: req.admin,
      action: 'ADDON_UPDATED',
      category: 'pricing',
      targetType: 'addon',
      targetId: id,
      summary: `Updated add-on "${addonDoc.name}" (₹${oldPrice} → ₹${nextPrice}, ${nextActive ? 'Active' : 'Inactive'})`
    });

    return res.json({
      addon: {
        id: updated.id,
        category: updated.category,
        adminCategory: updated.adminCategory || updated.category,
        name: updated.name,
        description: updated.description || '',
        price: Number(updated.price),
        isActive: Boolean(updated.isActive),
        updatedAt: updated.updatedAt
      }
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/admin/customer-images
router.get('/customer-images', async (_req, res, next) => {
  try {
    const { db } = await connectToDatabase();
    const c = getCollections(db);

    const docs = await c.customerImages
      .find({}, { projection: { data: 0 } })
      .sort({ createdAt: -1 })
      .limit(100)
      .toArray();

    return res.json({
      images: docs.map(doc => ({
        id: String(doc._id),
        assetId: doc.assetId,
        fileName: doc.fileName,
        mimeType: doc.mimeType,
        sizeBytes: Number(doc.sizeBytes || 0),
        productType: doc.productType || '',
        orderId: doc.orderId || '',
        imageUrl: `/api/uploads/${doc.assetId}`,
        createdAt: doc.createdAt
      }))
    });
  } catch (err) {
    next(err);
  }
});

export default router;
