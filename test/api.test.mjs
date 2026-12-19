import test from 'node:test';
import assert from 'node:assert/strict';
import { createAppServer } from '../src/server.mjs';

async function startTestServer() {
  const { server, db } = createAppServer({ dbPath: ':memory:' });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  async function api(path, options = {}, token = null) {
    const res = await fetch(`${baseUrl}${path}`, {
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(options.headers || {}),
      },
      ...options,
    });
    const data = await res.json();
    return { status: res.status, data };
  }

  return {
    baseUrl,
    api,
    close: () =>
      new Promise((resolve) => {
        server.close(() => {
          db.close();
          resolve();
        });
      }),
  };
}

test('JANYNDA MVP enforces auth, geo privacy, nearby notifications, lending lifecycle, chat, and metrics', async () => {
  const ctx = await startTestServer();

  try {
    // 1. Health & free capabilities check
    const health = await ctx.api('/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.data.freeMutualHelpOnly, true);

    const caps = await ctx.api('/api/capabilities?communityId=comm-solnechny');
    assert.equal(caps.status, 200);
    assert.equal(caps.data.capabilities.mutualHelpFree, true);
    assert.equal(caps.data.capabilities.adsEnabled, false);

    // Unauthenticated feed rejected
    const unauthFeed = await ctx.api('/api/requests');
    assert.equal(unauthFeed.status, 401);

    // 2. Register a real account with map coordinates (~120m from ЖК Солнечный center)
    const regAigul = await ctx.api('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Айгуль',
        contact: '+7 700 555 11 22',
        password: 'secret123',
        communityId: 'comm-solnechny',
        locationLabel: 'ЖК Солнечный, двор 2',
        radiusM: 500,
        lat: 43.2392,
        lng: 76.8895,
        bioSkills: 'Есть набор инструментов',
      }),
    });
    assert.equal(regAigul.status, 201);
    const aigul = regAigul.data.user;
    const aigulToken = regAigul.data.token;
    assert.equal(aigul.contact, '+77005551122');

    // Login with wrong password fails
    const badLogin = await ctx.api('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ contact: '+77005551122', password: 'wrong' }),
    });
    assert.equal(badLogin.status, 401);

    // Login with seeded neighbor Timur & distant neighbor Farida
    const loginTimur = await ctx.api('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ contact: 'timur@janynda.app', password: 'janynda123' }),
    });
    assert.equal(loginTimur.status, 200);
    const timurToken = loginTimur.data.token;

    const regFarida = await ctx.api('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Фарида',
        contact: 'farida@janynda.app',
        password: 'secret123',
        communityId: 'comm-center',
        radiusM: 500,
        lat: 43.2565,
        lng: 76.942,
      }),
    });
    const faridaToken = regFarida.data.token;

    // 2.5 Open SSE real-time stream for Timur before Aigul creates a request
    const sseAbort = new AbortController();
    const sseRes = await fetch(`${ctx.baseUrl}/api/events?token=${encodeURIComponent(timurToken)}`, {
      signal: sseAbort.signal,
    });
    assert.equal(sseRes.status, 200);
    const sseReader = sseRes.body.getReader();
    const decoder = new TextDecoder();
    const firstChunk = await sseReader.read();
    assert.match(decoder.decode(firstChunk.value), /event: connected/);

    // 3. Aigul publishes an item borrowing request -> notifies nearby Timur, NOT distant Farida
    const createdReq = await ctx.api('/api/requests', {
      method: 'POST',
      body: JSON.stringify({
        type: 'item',
        title: 'Нужен утюг на вечер',
        description: 'Погладить рубашку перед встречей',
        neededWhen: 'Сегодня',
        returnBy: 'Сегодня вечером',
      }),
    }, aigulToken);
    assert.equal(createdReq.status, 201);
    const req = createdReq.data.request;
    assert.equal(req.status, 'open');
    assert.ok(req.notifiedNeighbors >= 1);

    // Verify Timur receives the notification immediately over SSE
    const sseNotifChunk = await sseReader.read();
    const ssePayload = decoder.decode(sseNotifChunk.value);
    assert.match(ssePayload, /event: notification/);
    assert.match(ssePayload, /Нужен утюг на вечер/);
    sseAbort.abort();

    // Check raw lat/lng are NOT leaked in feed
    const timurFeed = await ctx.api('/api/requests?scope=feed', {}, timurToken);
    const ironCard = timurFeed.data.requests.find((r) => r.id === req.id);
    assert.ok(ironCard);
    assert.equal(ironCard.lat, undefined);
    assert.equal(ironCard.lng, undefined);
    assert.match(ironCard.author_distance, /^~/);

    // Verify Timur received notification, Farida did NOT
    const timurNotifs = await ctx.api('/api/notifications', {}, timurToken);
    assert.ok(timurNotifs.data.notifications.some((n) => n.type === 'nearby_request' && n.entity_id === req.id));
    const faridaNotifs = await ctx.api('/api/notifications', {}, faridaToken);
    assert.equal(faridaNotifs.data.notifications.some((n) => n.entity_id === req.id), false);

    // Author cannot respond to own request
    const selfResp = await ctx.api(`/api/requests/${req.id}/respond`, {
      method: 'POST',
      body: JSON.stringify({ initialMessage: 'Сам себе' }),
    }, aigulToken);
    assert.equal(selfResp.status, 400);

    // 4. Neighbor Timur responds -> opens private chat + notifies Aigul
    const respRes = await ctx.api(`/api/requests/${req.id}/respond`, {
      method: 'POST',
      body: JSON.stringify({ initialMessage: 'Утюг есть, заходите!' }),
    }, timurToken);
    assert.equal(respRes.status, 201);
    const responseId = respRes.data.response.id;

    // Non-participant Farida cannot read private chat
    const forbiddenChat = await ctx.api(`/api/chats/${responseId}`, {}, faridaToken);
    assert.equal(forbiddenChat.status, 403);

    // Author sends chat message -> notifies Timur
    const msgRes = await ctx.api(`/api/chats/${responseId}/messages`, {
      method: 'POST',
      body: JSON.stringify({ body: 'Спасибо! Зайду через 10 минут' }),
    }, aigulToken);
    assert.equal(msgRes.status, 201);

    // 5. Lifecycle: match -> reopen -> match -> hand_over -> complete (returned)
    const match1 = await ctx.api(`/api/requests/${req.id}/lifecycle`, {
      method: 'POST',
      body: JSON.stringify({ action: 'match', helperId: 'user-timur' }),
    }, aigulToken);
    assert.equal(match1.data.request.status, 'matched');

    const reopened = await ctx.api(`/api/requests/${req.id}/lifecycle`, {
      method: 'POST',
      body: JSON.stringify({ action: 'reopen' }),
    }, aigulToken);
    assert.equal(reopened.data.request.status, 'open');

    await ctx.api(`/api/requests/${req.id}/lifecycle`, {
      method: 'POST',
      body: JSON.stringify({ action: 'match', helperId: 'user-timur' }),
    }, aigulToken);

    const handedOver = await ctx.api(`/api/requests/${req.id}/lifecycle`, {
      method: 'POST',
      body: JSON.stringify({ action: 'hand_over' }),
    }, timurToken);
    assert.equal(handedOver.data.request.status, 'handed_over');

    const returned = await ctx.api(`/api/requests/${req.id}/lifecycle`, {
      method: 'POST',
      body: JSON.stringify({ action: 'complete' }),
    }, aigulToken);
    assert.equal(returned.data.request.status, 'returned');

    // Verify Timur's positive counters incremented
    const timurMe = await ctx.api('/api/auth/me', {}, timurToken);
    assert.equal(timurMe.data.user.helped_count, 3);
    assert.equal(timurMe.data.user.lent_count, 2);

    // 6. Send gratitude + mark notifications read
    const gratRes = await ctx.api(`/api/requests/${req.id}/gratitude`, {
      method: 'POST',
      body: JSON.stringify({ tag: 'Очень выручил(а)!', note: 'Большое спасибо!' }),
    }, aigulToken);
    assert.equal(gratRes.status, 201);

    const markRead = await ctx.api('/api/notifications/read', {
      method: 'POST',
      body: JSON.stringify({}),
    }, aigulToken);
    assert.equal(markRead.data.unreadCount, 0);

    // 7. Safety report hides target user's requests from reporter feed
    const reportRes = await ctx.api('/api/safety/report', {
      method: 'POST',
      body: JSON.stringify({ targetUserId: 'user-marat', reason: 'Спам' }),
    }, aigulToken);
    assert.equal(reportRes.status, 201);

    const feedAfterReport = await ctx.api('/api/requests?scope=feed', {}, aigulToken);
    assert.equal(feedAfterReport.data.requests.some((r) => r.author_id === 'user-marat'), false);

    // 8. Community metrics & CORS preflight
    const metricsRes = await ctx.api('/api/metrics?communityId=comm-solnechny');
    assert.equal(metricsRes.status, 200);
    assert.ok(metricsRes.data.metrics.fulfilledRequests >= 2);

    const corsPreflight = await fetch(`${ctx.baseUrl}/api/requests`, {
      method: 'OPTIONS',
      headers: { Origin: 'capacitor://localhost' },
    });
    assert.equal(corsPreflight.status, 204);
    assert.equal(corsPreflight.headers.get('access-control-allow-origin'), 'capacitor://localhost');
  } finally {
    await ctx.close();
  }
});
