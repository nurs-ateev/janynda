const EARTH_RADIUS_M = 6_371_000;

/** Compute great-circle distance in meters between two WGS84 coordinates. */
export function haversineMeters(lat1, lng1, lat2, lng2) {
  if (
    typeof lat1 !== 'number' || typeof lng1 !== 'number' ||
    typeof lat2 !== 'number' || typeof lng2 !== 'number' ||
    Number.isNaN(lat1) || Number.isNaN(lng1) || Number.isNaN(lat2) || Number.isNaN(lng2)
  ) {
    return null;
  }

  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * EARTH_RADIUS_M * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

/** Format raw meters into a privacy-safe rounded neighbor distance label. */
export function formatApproxDistance(meters) {
  if (meters === null || meters === undefined) return 'Рядом';
  if (meters < 50) return '~50 м';
  if (meters < 1000) {
    const rounded = Math.round(meters / 50) * 50;
    return `~${rounded} м`;
  }
  const km = (meters / 1000).toFixed(1).replace('.0', '');
  return `~${km} км`;
}
