const parseCoordinate = (value) => {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};

const extractCoords = (text = '') => {
  const value = String(text || '').trim();
  if (!value) return null;

  const patterns = [
    /[?&](?:q|query|ll)=(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/i,
    /@(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/,
    /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/i,
    /\/place\/[^/]*\/(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/i,
    /(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/,
  ];

  for (const pattern of patterns) {
    const match = value.match(pattern);
    if (!match) continue;
    const lat = parseCoordinate(match[1]);
    const lng = parseCoordinate(match[2]);
    if (lat == null || lng == null) continue;
    if (lat < -90 || lat > 90 || lng < -180 || lng > 180) continue;
    return { lat, lng };
  }
  return null;
};

export const isLikelyGoogleMapsUrl = (value = '') => {
  const text = String(value || '').trim().toLowerCase();
  if (!text) return false;
  return (
    text.includes('google.com/maps') ||
    text.includes('maps.google.com') ||
    text.includes('maps.app.goo.gl') ||
    text.includes('goo.gl/maps') ||
    /^-?\d+(\.\d+)?\s*,\s*-?\d+(\.\d+)?$/.test(text)
  );
};

/** Parse common Google Maps share / place / search URLs (or plain "lat,lng"). */
export const parseGoogleMapsUrl = (raw = '') => {
  const input = String(raw || '').trim();
  if (!input) return null;
  const coords = extractCoords(input);
  if (!coords) return null;
  return {
    lat: coords.lat,
    lng: coords.lng,
    mapsUrl: input,
  };
};

export const buildGoogleMapsUrl = (lat, lng) =>
  lat != null && lng != null ? `https://www.google.com/maps?q=${lat},${lng}` : '';
