import { URL } from 'node:url';
import { AppError, readJsonBody, sendJson } from './utils/http.mjs';
import { getCommunityCapabilities } from './services/entitlements.mjs';
import { getCommunityMetrics, recordEvent } from './services/metrics.mjs';
import {
  getUserByToken,
  getUserFromRequest,
  loginAccount,
  logoutAccount,
  registerAccount,
  sanitizeSelfUser,
  updateMemberLocationAndProfile,
} from './services/auth.mjs';
import { listNotifications, markNotificationsRead } from './services/notifications.mjs';
import { registerSseClient } from './services/realtime.mjs';
import {
  createRequest,
  getChatThread,
  listChatsForUser,
  listCommunities,
  listRequests,
  reportUser,
  respondToRequest,
  sendGratitude,
  sendMessage,
  updateRequestLifecycle,
} from './services/mutualHelp.mjs';

function applyCorsHeaders(req, res) {
  const origin = req.headers.origin || '*';
  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
}

function requireAuth(db, req) {
  const user = getUserFromRequest(db, req);
  if (!user) {
    throw new AppError('Требуется вход в аккаунт', 401);
  }
  return user;
}

/** Handle all /api/* HTTP endpoints cleanly and return true if matched. */
export async function handleApiRequest(req, res, db) {
  const url = new URL(req.url, 'http://localhost');
  const pathname = url.pathname;
  if (!pathname.startsWith('/api/')) {
    return false;
  }

  applyCorsHeaders(req, res);
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return true;
  }

  try {
    const method = req.method || 'GET';

    if (method === 'GET' && pathname === '/api/health') {
      sendJson(res, 200, { ok: true, service: 'janynda-mvp', freeMutualHelpOnly: true });
      return true;
    }

    if (method === 'GET' && pathname === '/api/communities') {
      sendJson(res, 200, { communities: listCommunities(db) });
      return true;
    }

    if (method === 'GET' && pathname === '/api/capabilities') {
      const communityId = url.searchParams.get('communityId') || 'comm-solnechny';
      sendJson(res, 200, { capabilities: getCommunityCapabilities(communityId) });
      return true;
    }

    // --- Authentication ---
    if (method === 'POST' && pathname === '/api/auth/register') {
      const body = await readJsonBody(req);
      const result = registerAccount(db, body);
      sendJson(res, 201, result);
      return true;
    }

    if (method === 'POST' && pathname === '/api/auth/login') {
      const body = await readJsonBody(req);
      const result = loginAccount(db, body);
      sendJson(res, 200, result);
      return true;
    }

    if (method === 'POST' && pathname === '/api/auth/logout') {
      const header = req.headers.authorization || '';
      const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
      logoutAccount(db, token);
      sendJson(res, 200, { ok: true });
      return true;
    }

    if (method === 'GET' && pathname === '/api/auth/me') {
      const user = requireAuth(db, req);
      sendJson(res, 200, { user: sanitizeSelfUser(user) });
      return true;
    }

    if ((method === 'PUT' || method === 'POST') && pathname === '/api/users/me/location') {
      const user = requireAuth(db, req);
      const body = await readJsonBody(req);
      const updated = updateMemberLocationAndProfile(db, user.id, body);
      sendJson(res, 200, { user: updated });
      return true;
    }

    // --- Real-time SSE Stream ---
    if (method === 'GET' && pathname === '/api/events') {
      const tokenParam = url.searchParams.get('token') || '';
      const user = getUserFromRequest(db, req) || getUserByToken(db, tokenParam);
      if (!user) {
        sendJson(res, 401, { error: 'Требуется вход в аккаунт' });
        return true;
      }
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      });
      res.write('event: connected\ndata: {"ok":true}\n\n');
      registerSseClient(user.id, res);
      return true;
    }

    // --- Notifications ---
    if (method === 'GET' && pathname === '/api/notifications') {
      const user = requireAuth(db, req);
      sendJson(res, 200, listNotifications(db, user.id));
      return true;
    }

    if (method === 'POST' && pathname === '/api/notifications/read') {
      const user = requireAuth(db, req);
      const body = await readJsonBody(req);
      markNotificationsRead(db, user.id, body.notificationIds);
      sendJson(res, 200, listNotifications(db, user.id));
      return true;
    }

    // --- Requests & Mutual Help ---
    if (method === 'GET' && pathname === '/api/requests') {
      const user = requireAuth(db, req);
      const communityId = url.searchParams.get('communityId') || user.community_id;
      const type = url.searchParams.get('type') || undefined;
      const scope = url.searchParams.get('scope') || 'feed';
      recordEvent(db, { userId: user.id, communityId, eventType: 'session_active' });
      sendJson(res, 200, {
        requests: listRequests(db, { communityId, type, scope, viewer: user }),
      });
      return true;
    }

    if (method === 'POST' && pathname === '/api/requests') {
      const user = requireAuth(db, req);
      const body = await readJsonBody(req);
      const request = createRequest(db, body, user);
      sendJson(res, 201, { request });
      return true;
    }

    const respondMatch = pathname.match(/^\/api\/requests\/([^/]+)\/respond$/);
    if (method === 'POST' && respondMatch) {
      const user = requireAuth(db, req);
      const body = await readJsonBody(req);
      const result = respondToRequest(db, {
        requestId: respondMatch[1],
        helperId: user.id,
        initialMessage: body.initialMessage,
      });
      sendJson(res, result.created ? 201 : 200, result);
      return true;
    }

    const lifecycleMatch = pathname.match(/^\/api\/requests\/([^/]+)\/lifecycle$/);
    if (method === 'POST' && lifecycleMatch) {
      const user = requireAuth(db, req);
      const body = await readJsonBody(req);
      const request = updateRequestLifecycle(db, {
        requestId: lifecycleMatch[1],
        actorId: user.id,
        action: body.action,
        helperId: body.helperId,
      });
      sendJson(res, 200, { request });
      return true;
    }

    const gratitudeMatch = pathname.match(/^\/api\/requests\/([^/]+)\/gratitude$/);
    if (method === 'POST' && gratitudeMatch) {
      const user = requireAuth(db, req);
      const body = await readJsonBody(req);
      const gratitude = sendGratitude(db, {
        requestId: gratitudeMatch[1],
        fromUserId: user.id,
        tag: body.tag,
        note: body.note,
      });
      sendJson(res, 201, { gratitude });
      return true;
    }

    // --- Private Chats ---
    if (method === 'GET' && pathname === '/api/chats') {
      const user = requireAuth(db, req);
      sendJson(res, 200, { chats: listChatsForUser(db, user.id) });
      return true;
    }

    const chatThreadMatch = pathname.match(/^\/api\/chats\/([^/]+)$/);
    if (method === 'GET' && chatThreadMatch) {
      const user = requireAuth(db, req);
      sendJson(res, 200, getChatThread(db, chatThreadMatch[1], user.id));
      return true;
    }

    const chatMsgMatch = pathname.match(/^\/api\/chats\/([^/]+)\/messages$/);
    if (method === 'POST' && chatMsgMatch) {
      const user = requireAuth(db, req);
      const body = await readJsonBody(req);
      const message = sendMessage(db, {
        responseId: chatMsgMatch[1],
        senderId: user.id,
        body: body.body,
      });
      sendJson(res, 201, { message });
      return true;
    }

    if (method === 'POST' && pathname === '/api/safety/report') {
      const user = requireAuth(db, req);
      const body = await readJsonBody(req);
      const report = reportUser(db, {
        reporterId: user.id,
        targetUserId: body.targetUserId,
        requestId: body.requestId,
        reason: body.reason,
      });
      sendJson(res, 201, { report });
      return true;
    }

    if (method === 'GET' && pathname === '/api/metrics') {
      const communityId = url.searchParams.get('communityId') || 'comm-solnechny';
      sendJson(res, 200, { metrics: getCommunityMetrics(db, communityId) });
      return true;
    }

    sendJson(res, 404, { error: 'Маршрут не найден' });
    return true;
  } catch (err) {
    if (err instanceof AppError) {
      sendJson(res, err.statusCode, { error: err.message });
      return true;
    }
    console.error('[API Error]', err);
    sendJson(res, 500, { error: 'Внутренняя ошибка сервера' });
    return true;
  }
}
