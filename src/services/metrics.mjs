/** Record a product analytics event for early community success measurement. */
export function recordEvent(db, { userId, communityId, eventType, entityId = null, meta = null }) {
  db.prepare(`
    INSERT INTO analytics_events (user_id, community_id, event_type, entity_id, meta_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(userId, communityId, eventType, entityId, meta ? JSON.stringify(meta) : null, new Date().toISOString());
}

/**
 * Compute early JANYNDA success metrics for a community:
 * - Active community members
 * - Requests published (total, item, assistance)
 * - % of requests receiving responses
 * - Successfully fulfilled requests
 * - Repeat usage (%)
 * - Community engagement (responses + messages + gratitudes)
 */
export function getCommunityMetrics(db, communityId) {
  const activeMembersRow = db.prepare(`
    SELECT COUNT(DISTINCT user_id) AS cnt
    FROM analytics_events
    WHERE community_id = ?
  `).get(communityId);

  const reqCounts = db.prepare(`
    SELECT
      COUNT(*) AS total,
      SUM(CASE WHEN type = 'item' THEN 1 ELSE 0 END) AS item_count,
      SUM(CASE WHEN type = 'assistance' THEN 1 ELSE 0 END) AS assistance_count,
      SUM(CASE WHEN status IN ('completed', 'returned') THEN 1 ELSE 0 END) AS fulfilled_count,
      SUM(CASE WHEN status != 'cancelled' THEN 1 ELSE 0 END) AS active_or_done_count
    FROM requests
    WHERE community_id = ?
  `).get(communityId);

  const respondedRow = db.prepare(`
    SELECT COUNT(DISTINCT r.id) AS cnt
    FROM requests r
    JOIN responses resp ON resp.request_id = r.id
    WHERE r.community_id = ? AND r.status != 'cancelled'
  `).get(communityId);

  const repeatUsersRow = db.prepare(`
    SELECT COUNT(*) AS cnt FROM (
      SELECT user_id
      FROM analytics_events
      WHERE community_id = ?
        AND event_type IN ('request_created', 'response_created', 'message_sent', 'gratitude_sent')
      GROUP BY user_id
      HAVING COUNT(*) >= 2
    )
  `).get(communityId);

  const engagementRow = db.prepare(`
    SELECT
      (SELECT COUNT(*) FROM responses resp JOIN requests r ON r.id = resp.request_id WHERE r.community_id = ?) AS responses_cnt,
      (SELECT COUNT(*) FROM messages m JOIN responses resp ON resp.id = m.response_id JOIN requests r ON r.id = resp.request_id WHERE r.community_id = ?) AS messages_cnt,
      (SELECT COUNT(*) FROM gratitudes g JOIN requests r ON r.id = g.request_id WHERE r.community_id = ?) AS gratitudes_cnt
  `).get(communityId, communityId, communityId);

  const activeMembers = activeMembersRow.cnt || 0;
  const totalRequests = reqCounts.total || 0;
  const activeOrDone = reqCounts.active_or_done_count || 0;
  const requestsWithResponses = respondedRow.cnt || 0;
  const fulfilledRequests = reqCounts.fulfilled_count || 0;
  const repeatUsers = repeatUsersRow.cnt || 0;

  const responseRatePct = activeOrDone > 0 ? Math.round((requestsWithResponses / activeOrDone) * 100) : 0;
  const fulfillmentRatePct = activeOrDone > 0 ? Math.round((fulfilledRequests / activeOrDone) * 100) : 0;
  const repeatUsagePct = activeMembers > 0 ? Math.round((repeatUsers / activeMembers) * 100) : 0;

  const responsesCount = engagementRow.responses_cnt || 0;
  const messagesCount = engagementRow.messages_cnt || 0;
  const gratitudesCount = engagementRow.gratitudes_cnt || 0;

  return {
    communityId,
    activeMembers,
    requestsPublished: {
      total: totalRequests,
      item: reqCounts.item_count || 0,
      assistance: reqCounts.assistance_count || 0,
    },
    requestsWithResponses,
    responseRatePct,
    fulfilledRequests,
    fulfillmentRatePct,
    repeatUsagePct,
    engagement: {
      responses: responsesCount,
      messages: messagesCount,
      gratitudes: gratitudesCount,
      totalInteractions: responsesCount + messagesCount + gratitudesCount,
    },
  };
}
