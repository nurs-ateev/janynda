import { URL } from 'node:url';
import { AppError, readJsonBody, sendJson } from './utils/http.mjs';
import { getCommunityCapabilities } from './services/entitlements.mjs';
import { getCommunityMetrics, recordEvent } from './services/metrics.mjs';
import {
  createRequest,
  getChatThread,
  listChatsForUser,
  listCommunities,
  listRequests,
  listUsers,
  registerOrUpdateMember,
  reportUser,
  respondToRequest,
  sendGratitude,
  sendMessage,
  updateRequestLifecycle,
} from './services/mutualHelp.mjs';

/** Set CORS headers so Capacitor Android/iOS WebViews can talk to the API cleanly. */
function applyCorsHeaders(req, res) {
  const origin = req.headers.origin || '*';
  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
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

    if (method === 'GET' && pathname === '/api/users') {
      const communityId = url.searchParams.get('communityId') || undefined;
      sendJson(res, 200, { users: listUsers(db, communityId) });
      return true;
    }

    if (method === 'POST' && pathname === '/api/users/onboard') {
      const body = await readJsonBody(req);
      const user = registerOrUpdateMember(db, body);
      sendJson(res, body.userId ? 200 : 201, { user });
      return true;
    }

    if (method === 'GET' && pathname === '/api/requests') {
      const communityId = url.searchParams.get('communityId') || 'comm-solnechny';
      const type = url.searchParams.get('type') || undefined;
      const scope = url.searchParams.get('scope') || 'feed';
      const viewerId = url.searchParams.get('viewerId') || undefined;
      if (viewerId) {
        recordEvent(db, { userId: viewerId, communityId, eventType: 'session_active' });
      }
      sendJson(res, 200, {
        requests: listRequests(db, { communityId, type, scope, viewerId }),
      });
      return true;
    }

    if (method === 'POST' && pathname === '/api/requests') {
      const body = await readJsonBody(req);
      const request = createRequest(db, body);
      sendJson(res, 201, { request });
      return true;
    }

    const respondMatch = pathname.match(/^\/api\/requests\/([^/]+)\/respond$/);
    if (method === 'POST' && respondMatch) {
      const body = await readJsonBody(req);
      const result = respondToRequest(db, {
        requestId: respondMatch[1],
        helperId: body.helperId,
        initialMessage: body.initialMessage,
      });
      sendJson(res, result.created ? 201 : 200, result);
      return true;
    }

    const lifecycleMatch = pathname.match(/^\/api\/requests\/([^/]+)\/lifecycle$/);
    if (method === 'POST' && lifecycleMatch) {
      const body = await readJsonBody(req);
      const request = updateRequestLifecycle(db, {
        requestId: lifecycleMatch[1],
        actorId: body.actorId,
        action: body.action,
        helperId: body.helperId,
      });
      sendJson(res, 200, { request });
      return true;
    }

    const gratitudeMatch = pathname.match(/^\/api\/requests\/([^/]+)\/gratitude$/);
    if (method === 'POST' && gratitudeMatch) {
      const body = await readJsonBody(req);
      const gratitude = sendGratitude(db, {
        requestId: gratitudeMatch[1],
        fromUserId: body.fromUserId,
        tag: body.tag,
        note: body.note,
      });
      sendJson(res, 201, { gratitude });
      return true;
    }

    if (method === 'GET' && pathname === '/api/chats') {
      const userId = url.searchParams.get('userId');
      if (!userId) {
        throw new AppError('Параметр userId обязателен', 400);
      }
      sendJson(res, 200, { chats: listChatsForUser(db, userId) });
      return true;
    }

    const chatThreadMatch = pathname.match(/^\/api\/chats\/([^/]+)$/);
    if (method === 'GET' && chatThreadMatch) {
      const viewerId = url.searchParams.get('viewerId') || undefined;
      sendJson(res, 200, getChatThread(db, chatThreadMatch[1], viewerId));
      return true;
    }

    const chatMsgMatch = pathname.match(/^\/api\/chats\/([^/]+)\/messages$/);
    if (method === 'POST' && chatMsgMatch) {
      const body = await readJsonBody(req);
      const message = sendMessage(db, {
        responseId: chatMsgMatch[1],
        senderId: body.senderId,
        body: body.body,
      });
      sendJson(res, 201, { message });
      return true;
    }

    if (method === 'POST' && pathname === '/api/safety/report') {
      const body = await readJsonBody(req);
      const report = reportUser(db, body);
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
