import { AppError, createId, requireText } from '../utils/http.mjs';
import { formatApproxDistance, haversineMeters } from '../utils/geo.mjs';
import { recordEvent } from './metrics.mjs';
import { createNotification, notifyNearbyNeighbors } from './notifications.mjs';

function getUserOrThrow(db, userId) {
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
  if (!user) {
    throw new AppError('Пользователь не найден', 404);
  }
  return user;
}

function getRequestOrThrow(db, requestId) {
  const reqRow = db.prepare('SELECT * FROM requests WHERE id = ?').get(requestId);
  if (!reqRow) {
    throw new AppError('Просьба не найдена', 404);
  }
  return reqRow;
}

export function listCommunities(db) {
  return db.prepare('SELECT id, name, city, default_radius_m, center_lat, center_lng FROM communities ORDER BY name ASC').all();
}

/** List neighbor requests with privacy-safe approximate distances computed from viewer coordinates. */
export function listRequests(db, { communityId, type, scope = 'feed', viewer }) {
  const viewerId = viewer?.id || '';
  const params = [];
  const where = ['1 = 1'];

  if (type === 'item' || type === 'assistance') {
    where.push('r.type = ?');
    params.push(type);
  }

  if (scope === 'feed') {
    where.push("r.status IN ('open', 'matched', 'handed_over')");
  } else if (scope === 'my_requests' && viewerId) {
    where.push('r.author_id = ?');
    params.push(viewerId);
  } else if (scope === 'my_helps' && viewerId) {
    where.push(`(
      r.matched_helper_id = ?
      OR EXISTS (SELECT 1 FROM responses resp WHERE resp.request_id = r.id AND resp.helper_id = ?)
    )`);
    params.push(viewerId, viewerId);
  }

  if (viewerId) {
    where.push(`NOT EXISTS (
      SELECT 1 FROM safety_reports sr
      WHERE sr.reporter_id = ? AND sr.target_user_id = r.author_id
    )`);
    params.push(viewerId);
  }

  const sql = `
    SELECT
      r.id, r.author_id, r.community_id, r.type, r.title, r.description,
      r.photo_data_url, r.needed_when, r.return_by, r.status,
      r.matched_helper_id, r.handed_over_at, r.completed_at, r.created_at,
      r.lat AS req_lat, r.lng AS req_lng,
      u.name AS author_name,
      u.avatar_color AS author_color,
      u.distance_label AS fallback_distance,
      u.helped_count AS author_helped_count,
      mh.name AS matched_helper_name,
      (SELECT COUNT(*) FROM responses resp WHERE resp.request_id = r.id) AS response_count,
      (SELECT resp.id FROM responses resp WHERE resp.request_id = r.id AND resp.helper_id = ? LIMIT 1) AS viewer_response_id,
      (SELECT g.id FROM gratitudes g WHERE g.request_id = r.id LIMIT 1) AS gratitude_id
    FROM requests r
    JOIN users u ON u.id = r.author_id
    LEFT JOIN users mh ON mh.id = r.matched_helper_id
    WHERE ${where.join(' AND ')}
    ORDER BY
      CASE r.status WHEN 'open' THEN 0 WHEN 'matched' THEN 1 WHEN 'handed_over' THEN 2 ELSE 3 END,
      r.created_at DESC
  `;

  const rows = db.prepare(sql).all(viewerId, ...params);
  const maxRadius = viewer?.radius_m || 500;
  const targetComm = communityId || viewer?.community_id;

  const enriched = [];
  for (const row of rows) {
    const { req_lat: reqLat, req_lng: reqLng, fallback_distance: fallbackDist, ...publicRow } = row;
    const distMeters = viewer
      ? haversineMeters(viewer.lat, viewer.lng, reqLat, reqLng)
      : null;

    if (scope === 'feed' && viewer) {
      const isOwn = publicRow.author_id === viewer.id;
      const inRadius = distMeters !== null
        ? distMeters <= maxRadius
        : publicRow.community_id === targetComm;
      if (!isOwn && !inRadius) {
        continue;
      }
    }

    enriched.push({
      ...publicRow,
      distance_m: distMeters,
      author_distance: distMeters !== null ? formatApproxDistance(distMeters) : fallbackDist,
    });
  }

  return enriched;
}

/** Publish a new free mutual-help request and notify nearby neighbors within radius. */
export function createRequest(db, payload, authorUser) {
  const author = getUserOrThrow(db, authorUser.id);
  const type = payload.type;
  if (type !== 'item' && type !== 'assistance') {
    throw new AppError('Тип просьбы должен быть item или assistance', 400);
  }

  const title = requireText(payload.title, 'Что вам нужно', 120);
  const description = typeof payload.description === 'string' ? payload.description.trim().slice(0, 400) : '';
  const neededWhen = typeof payload.neededWhen === 'string' && payload.neededWhen.trim()
    ? payload.neededWhen.trim().slice(0, 60)
    : 'Сегодня';

  let returnBy = null;
  if (type === 'item') {
    returnBy = requireText(payload.returnBy || 'Через 1–2 дня', 'Когда вернёте', 60);
  }

  const photoDataUrl =
    typeof payload.photoDataUrl === 'string' && payload.photoDataUrl.startsWith('data:image/')
      ? payload.photoDataUrl.slice(0, 300_000)
      : null;

  const id = createId('req');
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO requests (
      id, author_id, community_id, type, title, description, photo_data_url,
      needed_when, return_by, lat, lng, status, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?)
  `).run(
    id, author.id, author.community_id, type, title, description, photoDataUrl,
    neededWhen, returnBy, author.lat, author.lng, now
  );

  const created = db.prepare(`
    SELECT id, author_id, community_id, type, title, description, photo_data_url,
           needed_when, return_by, lat, lng, status, matched_helper_id, created_at
    FROM requests WHERE id = ?
  `).get(id);

  const notifiedNeighbors = notifyNearbyNeighbors(db, created, author);

  recordEvent(db, {
    userId: author.id,
    communityId: author.community_id,
    eventType: 'request_created',
    entityId: id,
    meta: { type, notifiedNeighbors },
  });

  const { lat: _lat, lng: _lng, ...publicReq } = created;
  return {
    ...publicReq,
    author_name: author.name,
    author_color: author.avatar_color,
    author_distance: '~0 м',
    author_helped_count: author.helped_count,
    notifiedNeighbors,
  };
}

/** Respond to a neighbor's request, open a 1-on-1 private chat, and notify the author. */
export function respondToRequest(db, { requestId, helperId, initialMessage }) {
  const reqRow = getRequestOrThrow(db, requestId);
  const helper = getUserOrThrow(db, helperId);

  if (reqRow.author_id === helper.id) {
    throw new AppError('Нельзя откликнуться на собственную просьбу', 400);
  }

  const existing = db.prepare('SELECT * FROM responses WHERE request_id = ? AND helper_id = ?').get(reqRow.id, helper.id);
  if (existing) {
    return { response: existing, created: false };
  }

  if (reqRow.status !== 'open') {
    throw new AppError('На эту просьбу уже найден помощник', 409);
  }

  const messageText = requireText(
    initialMessage || 'Привет! Могу помочь с этим 😊',
    'Сообщение соседу',
    500
  );

  const responseId = createId('resp');
  const messageId = createId('msg');
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO responses (id, request_id, helper_id, initial_message, status, created_at)
    VALUES (?, ?, ?, ?, 'pending', ?)
  `).run(responseId, reqRow.id, helper.id, messageText, now);

  db.prepare(`
    INSERT INTO messages (id, response_id, sender_id, body, created_at)
    VALUES (?, ?, ?, ?, ?)
  `).run(messageId, responseId, helper.id, messageText, now);

  createNotification(db, {
    userId: reqRow.author_id,
    type: 'new_response',
    title: `Отклик на «${reqRow.title}»`,
    body: `${helper.name}: «${messageText}»`,
    entityId: responseId,
  });

  recordEvent(db, {
    userId: helper.id,
    communityId: reqRow.community_id,
    eventType: 'response_created',
    entityId: responseId,
    meta: { requestId: reqRow.id },
  });
  recordEvent(db, {
    userId: helper.id,
    communityId: reqRow.community_id,
    eventType: 'message_sent',
    entityId: responseId,
  });

  return {
    response: db.prepare('SELECT * FROM responses WHERE id = ?').get(responseId),
    created: true,
  };
}

/** List all 1-on-1 private chat threads involving the given neighbor. */
export function listChatsForUser(db, userId) {
  const viewer = getUserOrThrow(db, userId);
  const rows = db.prepare(`
    SELECT
      resp.id AS response_id,
      resp.request_id,
      resp.helper_id,
      resp.status AS response_status,
      r.title AS request_title,
      r.type AS request_type,
      r.status AS request_status,
      r.return_by AS request_return_by,
      r.author_id,
      r.matched_helper_id,
      CASE WHEN r.author_id = ? THEN h.id ELSE a.id END AS peer_id,
      CASE WHEN r.author_id = ? THEN h.name ELSE a.name END AS peer_name,
      CASE WHEN r.author_id = ? THEN h.avatar_color ELSE a.avatar_color END AS peer_color,
      CASE WHEN r.author_id = ? THEN h.lat ELSE a.lat END AS peer_lat,
      CASE WHEN r.author_id = ? THEN h.lng ELSE a.lng END AS peer_lng,
      CASE WHEN r.author_id = ? THEN h.distance_label ELSE a.distance_label END AS fallback_distance,
      (SELECT m.body FROM messages m WHERE m.response_id = resp.id ORDER BY m.created_at DESC LIMIT 1) AS last_message,
      (SELECT m.created_at FROM messages m WHERE m.response_id = resp.id ORDER BY m.created_at DESC LIMIT 1) AS last_message_at
    FROM responses resp
    JOIN requests r ON r.id = resp.request_id
    JOIN users a ON a.id = r.author_id
    JOIN users h ON h.id = resp.helper_id
    WHERE r.author_id = ? OR resp.helper_id = ?
    ORDER BY COALESCE(last_message_at, resp.created_at) DESC
  `).all(userId, userId, userId, userId, userId, userId, userId, userId);

  return rows.map(({ peer_lat: pLat, peer_lng: pLng, fallback_distance: fb, ...row }) => {
    const dist = haversineMeters(viewer.lat, viewer.lng, pLat, pLng);
    return {
      ...row,
      peer_distance: dist !== null ? formatApproxDistance(dist) : fb,
    };
  });
}

/** Load a specific 1-on-1 chat thread with its request card and messages. */
export function getChatThread(db, responseId, viewerId) {
  const viewer = getUserOrThrow(db, viewerId);
  const row = db.prepare(`
    SELECT
      resp.*,
      r.title AS request_title,
      r.description AS request_description,
      r.type AS request_type,
      r.status AS request_status,
      r.return_by AS request_return_by,
      r.needed_when AS request_needed_when,
      r.author_id,
      r.matched_helper_id,
      a.name AS author_name,
      a.avatar_color AS author_color,
      a.lat AS author_lat,
      a.lng AS author_lng,
      a.distance_label AS author_fallback_dist,
      h.name AS helper_name,
      h.avatar_color AS helper_color,
      h.lat AS helper_lat,
      h.lng AS helper_lng,
      h.distance_label AS helper_fallback_dist,
      (SELECT g.id FROM gratitudes g WHERE g.request_id = r.id LIMIT 1) AS gratitude_id
    FROM responses resp
    JOIN requests r ON r.id = resp.request_id
    JOIN users a ON a.id = r.author_id
    JOIN users h ON h.id = resp.helper_id
    WHERE resp.id = ?
  `).get(responseId);

  if (!row) {
    throw new AppError('Чат не найден', 404);
  }
  if (row.author_id !== viewerId && row.helper_id !== viewerId) {
    throw new AppError('Нет доступа к этому чату', 403);
  }

  const {
    author_lat: aLat, author_lng: aLng, author_fallback_dist: aFb,
    helper_lat: hLat, helper_lng: hLng, helper_fallback_dist: hFb,
    ...thread
  } = row;

  const authorDist = haversineMeters(viewer.lat, viewer.lng, aLat, aLng);
  const helperDist = haversineMeters(viewer.lat, viewer.lng, hLat, hLng);

  const messages = db.prepare(`
    SELECT m.*, u.name AS sender_name
    FROM messages m
    JOIN users u ON u.id = m.sender_id
    WHERE m.response_id = ?
    ORDER BY m.created_at ASC
  `).all(responseId);

  return {
    thread: {
      ...thread,
      author_distance: authorDist !== null ? formatApproxDistance(authorDist) : aFb,
      helper_distance: helperDist !== null ? formatApproxDistance(helperDist) : hFb,
    },
    messages,
  };
}

/** Send a private message inside a request-scoped chat thread and notify the peer. */
export function sendMessage(db, { responseId, senderId, body }) {
  const thread = db.prepare(`
    SELECT resp.*, r.author_id, r.community_id, r.title AS request_title
    FROM responses resp
    JOIN requests r ON r.id = resp.request_id
    WHERE resp.id = ?
  `).get(responseId);

  if (!thread) {
    throw new AppError('Чат не найден', 404);
  }
  if (senderId !== thread.author_id && senderId !== thread.helper_id) {
    throw new AppError('Нет доступа к этому чату', 403);
  }

  const sender = getUserOrThrow(db, senderId);
  const cleanBody = requireText(body, 'Сообщение', 1000);
  const id = createId('msg');
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO messages (id, response_id, sender_id, body, created_at)
    VALUES (?, ?, ?, ?, ?)
  `).run(id, responseId, senderId, cleanBody, now);

  const recipientId = senderId === thread.author_id ? thread.helper_id : thread.author_id;
  createNotification(db, {
    userId: recipientId,
    type: 'new_message',
    title: `${sender.name} (${thread.request_title})`,
    body: cleanBody,
    entityId: responseId,
  });

  recordEvent(db, {
    userId: senderId,
    communityId: thread.community_id,
    eventType: 'message_sent',
    entityId: responseId,
  });

  return db.prepare(`
    SELECT m.*, u.name AS sender_name FROM messages m JOIN users u ON u.id = m.sender_id WHERE m.id = ?
  `).get(id);
}

/** Transition request / borrowing lifecycle states cleanly and safely. */
export function updateRequestLifecycle(db, { requestId, actorId, action, helperId }) {
  const reqRow = getRequestOrThrow(db, requestId);
  getUserOrThrow(db, actorId);

  const isAuthor = reqRow.author_id === actorId;
  const isMatchedHelper = reqRow.matched_helper_id === actorId;
  const now = new Date().toISOString();

  switch (action) {
    case 'match': {
      if (!isAuthor) {
        throw new AppError('Только автор может выбрать помощника', 403);
      }
      if (reqRow.status !== 'open') {
        throw new AppError('Помощник уже выбран или просьба закрыта', 409);
      }
      const chosenHelperId = helperId;
      const resp = db.prepare('SELECT * FROM responses WHERE request_id = ? AND helper_id = ?').get(reqRow.id, chosenHelperId);
      if (!resp) {
        throw new AppError('Сначала сосед должен откликнуться на просьбу', 400);
      }
      db.prepare("UPDATE requests SET status = 'matched', matched_helper_id = ? WHERE id = ?").run(chosenHelperId, reqRow.id);
      db.prepare("UPDATE responses SET status = CASE WHEN helper_id = ? THEN 'accepted' ELSE 'closed' END WHERE request_id = ?")
        .run(chosenHelperId, reqRow.id);
      createNotification(db, {
        userId: chosenHelperId,
        type: 'request_update',
        title: 'Вы договорились о помощи',
        body: `Просьба «${reqRow.title}» переведена в статус «Договорились»`,
        entityId: resp.id,
      });
      break;
    }

    case 'reopen': {
      if (!isAuthor) {
        throw new AppError('Только автор может снова открыть просьбу', 403);
      }
      if (reqRow.status !== 'matched') {
        throw new AppError('Повторно открыть можно только просьбу на этапе договорённости', 409);
      }
      db.prepare("UPDATE requests SET status = 'open', matched_helper_id = NULL WHERE id = ?").run(reqRow.id);
      db.prepare("UPDATE responses SET status = 'pending' WHERE request_id = ?").run(reqRow.id);
      break;
    }

    case 'hand_over': {
      if (reqRow.type !== 'item') {
        throw new AppError('Передача вещи доступна только для запросов вещей', 400);
      }
      if (!isAuthor && !isMatchedHelper) {
        throw new AppError('Отметить передачу может только участник договорённости', 403);
      }
      if (reqRow.status !== 'matched') {
        throw new AppError('Сначала нужно подтвердить договорённость', 409);
      }
      db.prepare("UPDATE requests SET status = 'handed_over', handed_over_at = ? WHERE id = ?").run(now, reqRow.id);
      break;
    }

    case 'complete': {
      if (!isAuthor && !isMatchedHelper) {
        throw new AppError('Завершить просьбу может только участник договорённости', 403);
      }
      if (reqRow.status !== 'matched' && reqRow.status !== 'handed_over') {
        throw new AppError('Нельзя завершить просьбу в текущем статусе', 409);
      }
      const nextStatus = reqRow.type === 'item' ? 'returned' : 'completed';
      db.prepare('UPDATE requests SET status = ?, completed_at = ? WHERE id = ?').run(nextStatus, now, reqRow.id);

      if (reqRow.matched_helper_id) {
        const lentDelta = reqRow.type === 'item' ? 1 : 0;
        db.prepare('UPDATE users SET helped_count = helped_count + 1, lent_count = lent_count + ? WHERE id = ?')
          .run(lentDelta, reqRow.matched_helper_id);
      }

      recordEvent(db, {
        userId: actorId,
        communityId: reqRow.community_id,
        eventType: 'request_fulfilled',
        entityId: reqRow.id,
        meta: { type: reqRow.type },
      });
      break;
    }

    case 'cancel': {
      if (!isAuthor) {
        throw new AppError('Только автор может отменить просьбу', 403);
      }
      if (reqRow.status !== 'open' && reqRow.status !== 'matched') {
        throw new AppError('Нельзя отменить уже выполненную просьбу', 409);
      }
      db.prepare("UPDATE requests SET status = 'cancelled' WHERE id = ?").run(reqRow.id);
      db.prepare("UPDATE responses SET status = 'closed' WHERE request_id = ?").run(reqRow.id);
      break;
    }

    default:
      throw new AppError('Неизвестное действие жизненного цикла', 400);
  }

  const updated = getRequestOrThrow(db, reqRow.id);
  const { lat: _lat, lng: _lng, ...publicReq } = updated;
  return publicReq;
}

/** Send a warm, non-commercial thank-you to the neighbor who helped. */
export function sendGratitude(db, { requestId, fromUserId, tag, note = '' }) {
  const reqRow = getRequestOrThrow(db, requestId);
  const author = getUserOrThrow(db, fromUserId);
  if (reqRow.author_id !== fromUserId) {
    throw new AppError('Поблагодарить может автор просьбы', 403);
  }
  if (reqRow.status !== 'completed' && reqRow.status !== 'returned') {
    throw new AppError('Поблагодарить можно после выполнения просьбы', 409);
  }
  if (!reqRow.matched_helper_id) {
    throw new AppError('Для этой просьбы не указан помощник', 400);
  }

  const existing = db.prepare('SELECT id FROM gratitudes WHERE request_id = ?').get(reqRow.id);
  if (existing) {
    throw new AppError('Благодарность по этой просьбе уже отправлена', 409);
  }

  const cleanTag = requireText(tag || 'Очень выручил(а)!', 'Тег благодарности', 60);
  const cleanNote = typeof note === 'string' ? note.trim().slice(0, 250) : '';
  const id = createId('grat');
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO gratitudes (id, request_id, from_user_id, to_user_id, tag, note, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(id, reqRow.id, fromUserId, reqRow.matched_helper_id, cleanTag, cleanNote, now);

  createNotification(db, {
    userId: reqRow.matched_helper_id,
    type: 'gratitude',
    title: `${author.name} сказал(а) спасибо!`,
    body: cleanTag + (cleanNote ? ` — ${cleanNote}` : ''),
    entityId: reqRow.id,
  });

  recordEvent(db, {
    userId: fromUserId,
    communityId: reqRow.community_id,
    eventType: 'gratitude_sent',
    entityId: id,
  });

  return db.prepare('SELECT * FROM gratitudes WHERE id = ?').get(id);
}

/** File a safety report and hide the reported user's requests from the reporter. */
export function reportUser(db, { reporterId, targetUserId, requestId = null, reason }) {
  getUserOrThrow(db, reporterId);
  getUserOrThrow(db, targetUserId);
  if (reporterId === targetUserId) {
    throw new AppError('Нельзя пожаловаться на себя', 400);
  }
  const cleanReason = requireText(reason, 'Причина жалобы', 300);
  const id = createId('rep');
  db.prepare(`
    INSERT INTO safety_reports (id, reporter_id, target_user_id, request_id, reason, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(id, reporterId, targetUserId, requestId, cleanReason, new Date().toISOString());

  return { id, status: 'recorded' };
}
