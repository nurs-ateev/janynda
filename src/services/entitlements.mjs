/**
 * Future Monetization Extensibility Boundary (MVP Stub).
 *
 * MVP Rules guarantee that all core mutual-help features are 100% free with zero
 * paywalls, subscriptions, commissions, or ads.
 *
 * When introducing future B2B subscriptions (e.g., residential management portals)
 * or optional Premium features, attach capability flags here keyed by community/user
 * without altering core requests, lending, or private chat logic.
 */
export function getCommunityCapabilities(_communityId) {
  return {
    mutualHelpFree: true,
    privateChatFree: true,
    borrowingFree: true,
    adsEnabled: false,
    marketplaceEnabled: false,
  };
}
