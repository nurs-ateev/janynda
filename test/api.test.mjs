import test from 'node:test';
import assert from 'node:assert/strict';
import { createAppServer } from '../src/server.mjs';

async function startTestServer() {
  const { server, db } = createAppServer({ dbPath: ':memory:' });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  async function api(path, options = {}) {
    const res = await fetch(`${baseUrl}${path}`, {
      headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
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

test('JANYNDA MVP enforces free mutual help, lending lifecycle, chat privacy, and metrics', async () => {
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
    assert.equal(caps.data.capabilities.marketplaceEnabled, false);

    // 2. Onboard a new neighbor
    const onboard = await ctx.api('/api/users/onboard', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Айгуль',
        communityId: 'comm-solnechny',
        radiusM: 500,
        bioSkills: 'Есть набор инструментов',
      }),
    });
    assert.equal(onboard.status, 201);
    const aigul = onboard.data.user;
    assert.equal(aigul.name, 'Айгуль');

    // 3. Publish an item borrowing request
    const createdReq = await ctx.api('/api/requests', {
      method: 'POST',
      body: JSON.stringify({
        authorId: aigul.id,
        type: 'item',
        title: 'Нужен утюг на вечер',
        description: 'Погладить рубашку перед встречей',
        neededWhen: 'Сегодня',
        returnBy: 'Сегодня вечером',
      }),
    });
    assert.equal(createdReq.status, 201);
    const req = createdReq.data.request;
    assert.equal(req.status, 'open');

    // Author cannot respond to own request
    const selfResp = await ctx.api(`/api/requests/${req.id}/respond`, {
      method: 'POST',
      body: JSON.stringify({ helperId: aigul.id, initialMessage: 'Сам себе' }),
    });
    assert.equal(selfResp.status, 400);

    // 4. Neighbor Timur responds -> opens private chat
    const respRes = await ctx.api(`/api/requests/${req.id}/respond`, {
      method: 'POST',
      body: JSON.stringify({ helperId: 'user-timur', initialMessage: 'Утюг есть, заходите!' }),
    });
    assert.equal(respRes.status, 201);
    const responseId = respRes.data.response.id;

    // Non-participant Marat cannot read private chat
    const forbiddenChat = await ctx.api(`/api/chats/${responseId}?viewerId=user-marat`);
    assert.equal(forbiddenChat.status, 403);

    // Author sends chat message
    const msgRes = await ctx.api(`/api/chats/${responseId}/messages`, {
      method: 'POST',
      body: JSON.stringify({ senderId: aigul.id, body: 'Спасибо! Зайду через 10 минут' }),
    });
    assert.equal(msgRes.status, 201);

    // 5. Lifecycle: match -> reopen -> match -> hand_over -> complete (returned)
    const match1 = await ctx.api(`/api/requests/${req.id}/lifecycle`, {
      method: 'POST',
      body: JSON.stringify({ actorId: aigul.id, action: 'match', helperId: 'user-timur' }),
    });
    assert.equal(match1.data.request.status, 'matched');

    const reopened = await ctx.api(`/api/requests/${req.id}/lifecycle`, {
      method: 'POST',
      body: JSON.stringify({ actorId: aigul.id, action: 'reopen' }),
    });
    assert.equal(reopened.data.request.status, 'open');

    await ctx.api(`/api/requests/${req.id}/lifecycle`, {
      method: 'POST',
      body: JSON.stringify({ actorId: aigul.id, action: 'match', helperId: 'user-timur' }),
    });

    const handedOver = await ctx.api(`/api/requests/${req.id}/lifecycle`, {
      method: 'POST',
      body: JSON.stringify({ actorId: 'user-timur', action: 'hand_over' }),
    });
    assert.equal(handedOver.data.request.status, 'handed_over');

    const returned = await ctx.api(`/api/requests/${req.id}/lifecycle`, {
      method: 'POST',
      body: JSON.stringify({ actorId: aigul.id, action: 'complete' }),
    });
    assert.equal(returned.data.request.status, 'returned');

    // Verify Timur's positive counters incremented
    const usersAfter = await ctx.api('/api/users?communityId=comm-solnechny');
    const timur = usersAfter.data.users.find((u) => u.id === 'user-timur');
    assert.equal(timur.helped_count, 3); // seeded 2 + 1
    assert.equal(timur.lent_count, 2); // seeded 1 + 1

    // 6. Send gratitude
    const gratRes = await ctx.api(`/api/requests/${req.id}/gratitude`, {
      method: 'POST',
      body: JSON.stringify({
        fromUserId: aigul.id,
        tag: 'Очень выручил(а)!',
        note: 'Большое спасибо!',
      }),
    });
    assert.equal(gratRes.status, 201);

    // 7. Safety report hides target user's requests from reporter feed
    const reportRes = await ctx.api('/api/safety/report', {
      method: 'POST',
      body: JSON.stringify({
        reporterId: aigul.id,
        targetUserId: 'user-marat',
        reason: 'Спам',
      }),
    });
    assert.equal(reportRes.status, 201);

    const feedAfterReport = await ctx.api(`/api/requests?communityId=comm-solnechny&scope=feed&viewerId=${aigul.id}`);
    assert.equal(feedAfterReport.data.requests.some((r) => r.author_id === 'user-marat'), false);

    // 8. Community metrics reflect all recorded activity
    const metricsRes = await ctx.api('/api/metrics?communityId=comm-solnechny');
    assert.equal(metricsRes.status, 200);
    const m = metricsRes.data.metrics;
    assert.ok(m.activeMembers >= 4);
    assert.ok(m.requestsPublished.total >= 5);
    assert.ok(m.fulfilledRequests >= 2);
    assert.ok(m.responseRatePct > 0);
    assert.ok(m.repeatUsagePct > 0);

    // 9. CORS preflight & Capacitor WebView origin support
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
