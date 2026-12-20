const parseCoordinate = (value) => {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};

const validCoords = (lat, lng) => {
  if (lat == null || lng == null) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  if (lat === 0 && lng === 0) return null;
  return { lat, lng };
};

const MAPS_URL_RE =
  /https?:\/\/(?:(?:www\.)?google\.[^\s/]+\/maps|maps\.google\.[^\s/]+|maps\.app\.goo\.gl|goo\.gl\/maps|g\.co\/kgs|share\.google)[^\s]*/i;
const BARE_MAPS_URL_RE =
  /(?:(?:www\.)?google\.[^\s/]+\/maps|maps\.google\.[^\s/]+|maps\.app\.goo\.gl|goo\.gl\/maps)[^\s]*/i;

export const extractGoogleMapsUrl = (raw = '') => {
  const text = String(raw || '').trim();
  if (!text) return '';
  const withProtocol = text.match(MAPS_URL_RE);
  if (withProtocol) return withProtocol[0].replace(/[),.;]+$/, '');
  const bare = text.match(BARE_MAPS_URL_RE);
  if (bare) return `https://${bare[0].replace(/[),.;]+$/, '')}`;
  return text;
};

const dmsToDecimal = (degrees, minutes, seconds, hemisphere) => {
  const sign = /[SW]/i.test(hemisphere) ? -1 : 1;
  return sign * (Number(degrees) + Number(minutes) / 60 + Number(seconds) / 3600);
};

const extractDmsCoords = (text = '') => {
  const match = String(text || '').match(
    /(\d{1,3})\s*[°\s]\s*(\d{1,2})\s*['′\s]\s*(\d{1,2}(?:\.\d+)?)\s*["″]?\s*([NSns])\s+(\d{1,3})\s*[°\s]\s*(\d{1,2})\s*['′\s]\s*(\d{1,2}(?:\.\d+)?)\s*["″]?\s*([EWew])/
  );
  if (!match) return null;
  return validCoords(
    dmsToDecimal(match[1], match[2], match[3], match[4]),
    dmsToDecimal(match[5], match[6], match[7], match[8])
  );
};

const extractCoords = (text = '') => {
  const value = String(text || '').trim();
  if (!value) return null;

  const patterns = [
    { re: /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/i, order: 'latlng' },
    { re: /[?&](?:q|query|ll|center|destination)=(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/i, order: 'latlng' },
    { re: /\/place\/[^/]*\/(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/i, order: 'latlng' },
    { re: /@(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/, order: 'latlng' },
  ];

  for (const pattern of patterns) {
    const match = value.match(pattern.re);
    if (!match) continue;
    const coords = validCoords(parseCoordinate(match[1]), parseCoordinate(match[2]));
    if (coords) return coords;
  }

  const dms = extractDmsCoords(value);
  if (dms) return dms;

  if (/^-?\d+(?:\.\d+)?\s*,\s*-?\d+(?:\.\d+)?$/.test(value)) {
    const [latText, lngText] = value.split(',');
    return validCoords(parseCoordinate(latText), parseCoordinate(lngText));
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
  const extracted = extractGoogleMapsUrl(input);
  const coords = extractCoords(input) || extractCoords(extracted);
  if (!coords) return null;
  return {
    lat: coords.lat,
    lng: coords.lng,
    mapsUrl: extracted || input,
  };
};

export const buildGoogleMapsUrl = (lat, lng) =>
  lat != null && lng != null ? `https://www.google.com/maps?q=${lat},${lng}` : '';
