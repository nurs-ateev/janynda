import { createId } from '../utils/http.mjs';
import { formatApproxDistance, haversineMeters } from '../utils/geo.mjs';
import { pushRealtimeEvent } from './realtime.mjs';

/** Create an in-app & instant SSE notification record for a user. */
export function createNotification(db, { userId, type, title, body, entityId = null }) {
  const id = createId('notif');
  const createdAt = new Date().toISOString();
  db.prepare(`
    INSERT INTO notifications (id, user_id, type, title, body, entity_id, is_read, created_at)
    VALUES (?, ?, ?, ?, ?, ?, 0, ?)
  `).run(id, userId, type, title, body, entityId, createdAt);

  pushRealtimeEvent(userId, 'notification', {
    id,
    user_id: userId,
    type,
    title,
    body,
    entity_id: entityId,
    is_read: 0,
    created_at: createdAt,
  });

  return id;
}

/** Notify nearby neighbors within their chosen radius when a new request is published. */
export function notifyNearbyNeighbors(db, request, author) {
  const candidates = db.prepare('SELECT id, name, community_id, radius_m, lat, lng FROM users WHERE id != ?').all(author.id);
  let notifiedCount = 0;

  for (const neighbor of candidates) {
    const dist = haversineMeters(request.lat, request.lng, neighbor.lat, neighbor.lng);
    const maxRadius = neighbor.radius_m || 500;
    const withinGeo = dist !== null && dist <= maxRadius;
    const sameCommunityNoGeo = dist === null && neighbor.community_id === request.community_id;

    if (withinGeo || sameCommunityNoGeo) {
      const distText = dist !== null ? ` (${formatApproxDistance(dist)})` : '';
      createNotification(db, {
        userId: neighbor.id,
        type: 'nearby_request',
        title: `Новая просьба рядом${distText}`,
        body: `${author.name}: «${request.title}»`,
        entityId: request.id,
      });
      notifiedCount += 1;
    }
  }

  return notifiedCount;
}

export function listNotifications(db, userId) {
  const items = db.prepare(`
    SELECT * FROM notifications
    WHERE user_id = ?
    ORDER BY created_at DESC
    LIMIT 40
  `).all(userId);
  const unreadRow = db.prepare('SELECT COUNT(*) AS cnt FROM notifications WHERE user_id = ? AND is_read = 0').get(userId);
  return {
    notifications: items,
    unreadCount: unreadRow.cnt || 0,
  };
}

export function markNotificationsRead(db, userId, notificationIds = null) {
  if (Array.isArray(notificationIds) && notificationIds.length > 0) {
    const placeholders = notificationIds.map(() => '?').join(',');
    db.prepare(`UPDATE notifications SET is_read = 1 WHERE user_id = ? AND id IN (${placeholders})`).run(
      userId,
      ...notificationIds
    );
  } else {
    db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(userId);
  }
}
