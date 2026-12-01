import { getCollections } from '../db/database.js';

/**
 * Records an administrator audit activity directly in MongoDB `admin_activities`.
 */
export async function logAdminActivity(db, {
  admin,
  action,
  entityType = 'system',
  entityId = '',
  summary = '',
  details = null
}) {
  if (!db || !admin) return;
  const c = getCollections(db);
  await c.adminActivities.insertOne({
    adminId: String(admin.id || admin._id || ''),
    adminName: String(admin.name || admin.username || 'Administrator'),
    adminEmail: String(admin.email || ''),
    action: String(action || 'ADMIN_ACTION'),
    entityType: String(entityType),
    entityId: String(entityId),
    summary: String(summary),
    details: details && typeof details === 'object' ? details : null,
    createdAt: new Date().toISOString()
  });
}
