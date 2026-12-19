/** In-memory Server-Sent Events (SSE) hub for instant neighbor notifications. */
const clientsByUser = new Map();

export function registerSseClient(userId, res) {
  let set = clientsByUser.get(userId);
  if (!set) {
    set = new Set();
    clientsByUser.set(userId, set);
  }
  set.add(res);

  const keepalive = setInterval(() => {
    try {
      res.write(': keepalive\n\n');
    } catch {
      cleanup();
    }
  }, 20_000);

  function cleanup() {
    clearInterval(keepalive);
    const current = clientsByUser.get(userId);
    if (current) {
      current.delete(res);
      if (current.size === 0) {
        clientsByUser.delete(userId);
      }
    }
  }

  res.on('close', cleanup);
  res.on('error', cleanup);
}

/** Push a real-time event to all active connections of a user. */
export function pushRealtimeEvent(userId, eventName, payload) {
  const set = clientsByUser.get(userId);
  if (!set || set.size === 0) return 0;

  const frame = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
  let delivered = 0;
  for (const res of set) {
    try {
      res.write(frame);
      delivered += 1;
    } catch {
      set.delete(res);
    }
  }
  return delivered;
}
