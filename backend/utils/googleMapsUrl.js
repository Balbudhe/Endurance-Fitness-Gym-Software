const https = require('https');
const { URL } = require('url');

const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const MAPS_HEADERS = {
  'User-Agent': BROWSER_UA,
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'en-US,en;q=0.9',
};

const SHORT_HOST_RE = /(^|\.)((maps\.)?app\.goo\.gl|goo\.gl|g\.co|share\.google)$/i;
const MAPS_URL_RE =
  /https?:\/\/(?:(?:www\.)?google\.[^\s/]+\/maps|maps\.google\.[^\s/]+|maps\.app\.goo\.gl|goo\.gl\/maps|g\.co\/kgs|share\.google)[^\s]*/i;
const BARE_MAPS_URL_RE =
  /(?:(?:www\.)?google\.[^\s/]+\/maps|maps\.google\.[^\s/]+|maps\.app\.goo\.gl|goo\.gl\/maps)[^\s]*/i;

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

const decodeMapsText = (value = '') => {
  let text = String(value || '').trim();
  if (!text) return '';
  text = text
    .replace(/\\u003d/gi, '=')
    .replace(/\\u0026/gi, '&')
    .replace(/&amp;/gi, '&');
  try {
    text = decodeURIComponent(text);
  } catch {
    // keep partially encoded text
  }
  return text;
};

const extractGoogleMapsUrl = (raw = '') => {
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

const extractCoordsFromMapsText = (text = '') => {
  const value = decodeMapsText(text);
  if (!value) return null;

  const patterns = [
    { re: /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/i, order: 'latlng' },
    { re: /[?&](?:q|query|ll|center|destination)=(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/i, order: 'latlng' },
    { re: /\/place\/[^/]*\/(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/i, order: 'latlng' },
    { re: /@(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/, order: 'latlng' },
    { re: /!2d(-?\d+(?:\.\d+)?)!3d(-?\d+(?:\.\d+)?)/i, order: 'lnglat' },
    { re: /\[null,null,(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)\]/, order: 'latlng' },
  ];

  for (const pattern of patterns) {
    const match = value.match(pattern.re);
    if (!match) continue;
    const first = parseCoordinate(match[1]);
    const second = parseCoordinate(match[2]);
    const coords =
      pattern.order === 'lnglat' ? validCoords(second, first) : validCoords(first, second);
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

const withTimeout = (ms) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  return { controller, done: () => clearTimeout(timer) };
};

const fetchText = async (url, { timeoutMs = 10000, redirect = 'follow' } = {}) => {
  const { controller, done } = withTimeout(timeoutMs);
  try {
    const response = await fetch(url, {
      method: 'GET',
      redirect,
      signal: controller.signal,
      headers: MAPS_HEADERS,
    });
    const text = await response.text();
    return {
      ok: response.ok,
      status: response.status,
      url: response.url || url,
      location: response.headers.get('location'),
      text,
    };
  } finally {
    done();
  }
};

const resolveHostIpv4 = async (hostname) => {
  const endpoints = [
    {
      url: `https://dns.google/resolve?name=${encodeURIComponent(hostname)}&type=A`,
      headers: MAPS_HEADERS,
    },
    {
      url: `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(hostname)}&type=A`,
      headers: { ...MAPS_HEADERS, Accept: 'application/dns-json' },
    },
  ];

  for (const endpoint of endpoints) {
    try {
      const { controller, done } = withTimeout(5000);
      try {
        const response = await fetch(endpoint.url, {
          headers: endpoint.headers,
          signal: controller.signal,
        });
        if (!response.ok) continue;
        const data = await response.json();
        const ips = (data.Answer || [])
          .filter((item) => item && item.type === 1 && item.data)
          .map((item) => String(item.data).trim())
          .filter(Boolean);
        if (ips.length) return ips;
      } finally {
        done();
      }
    } catch {
      // try the next resolver
    }
  }
  return [];
};

const requestByIp = (targetUrl, ip) =>
  new Promise((resolve, reject) => {
    const parsed = new URL(targetUrl);
    const req = https.request(
      {
        protocol: 'https:',
        host: ip,
        servername: parsed.hostname,
        path: `${parsed.pathname}${parsed.search}`,
        method: 'GET',
        headers: {
          Host: parsed.hostname,
          ...MAPS_HEADERS,
        },
        timeout: 10000,
      },
      (res) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => {
          resolve({
            status: res.statusCode || 0,
            location: res.headers.location || null,
            text: Buffer.concat(chunks).toString('utf8'),
            url: targetUrl,
          });
        });
      }
    );
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
    req.end();
  });

const fetchViaPublicDns = async (targetUrl) => {
  const parsed = new URL(targetUrl);
  const ips = await resolveHostIpv4(parsed.hostname);
  let lastError = null;
  for (const ip of ips.slice(0, 4)) {
    try {
      return await requestByIp(targetUrl, ip);
    } catch (error) {
      lastError = error;
    }
  }
  if (lastError) throw lastError;
  throw new Error('Could not resolve Maps short link');
};

const resolveMapsRedirects = async (startUrl) => {
  let current = startUrl;
  for (let hop = 0; hop < 8; hop += 1) {
    const parsed = new URL(current);
    let response;
    if (SHORT_HOST_RE.test(parsed.hostname)) {
      try {
        response = await fetchViaPublicDns(current);
      } catch {
        response = await fetchText(current, { redirect: 'manual', timeoutMs: 8000 });
      }
    } else {
      const followed = await fetchText(current, { redirect: 'follow', timeoutMs: 10000 });
      return followed;
    }

    const location = response.location;
    if (response.status >= 300 && response.status < 400 && location) {
      current = new URL(location, current).toString();
      continue;
    }
    return { ...response, url: current };
  }
  return { url: current, text: '', status: 0 };
};

const extractCid = (text = '') => {
  const value = decodeMapsText(text);
  const cidParam = value.match(/[?&]cid=(\d+)/i);
  if (cidParam) return cidParam[1];
  const ftid = value.match(/0x[0-9a-f]+:0x([0-9a-f]+)/i);
  if (!ftid) return null;
  try {
    return BigInt(`0x${ftid[1]}`).toString();
  } catch {
    return null;
  }
};

const decodePlaceName = (segment = '') => {
  let text = String(segment || '');
  try {
    text = decodeURIComponent(text);
  } catch {
    text = decodeMapsText(text);
  }
  text = text.replace(
    /([23456789CFGHJMPQRVWX]{4,8})\+([23456789CFGHJMPQRVWX]{2,7})/gi,
    '$1\u0000$2'
  );
  return text.replace(/\+/g, ' ').replace(/\u0000/g, '+').replace(/\s+/g, ' ').trim();
};

const rawSearchParam = (url, key) => {
  const search = String(url.search || '').replace(/^\?/, '');
  if (!search) return '';
  for (const part of search.split('&')) {
    const eq = part.indexOf('=');
    const name = eq >= 0 ? part.slice(0, eq) : part;
    const value = eq >= 0 ? part.slice(eq + 1) : '';
    let decodedName = name;
    try {
      decodedName = decodeURIComponent(name);
    } catch {
      decodedName = name;
    }
    if (decodedName === key && value) return decodePlaceName(value);
  }
  return '';
};

const extractMapsQuery = (rawUrl = '') => {
  const input = extractGoogleMapsUrl(rawUrl);
  try {
    const url = new URL(input);
    const params = ['q', 'query', 'destination', 'daddr', 'sll'];
    for (const key of params) {
      const value = rawSearchParam(url, key);
      if (value) return value;
    }
    const place = url.pathname.match(/\/maps\/place\/([^/]+)/i);
    if (place && place[1] && !/^data=/i.test(place[1])) {
      return decodePlaceName(place[1]);
    }
    const search = url.pathname.match(/\/maps\/search\/([^/]+)/i);
    if (search && search[1]) {
      return decodePlaceName(search[1]);
    }
  } catch {
    // not a URL
  }

  const plus = String(rawUrl || '').match(
    /\b([23456789CFGHJMPQRVWX]{4,8}\+[23456789CFGHJMPQRVWX]{2,3})\b/i
  );
  if (plus) return plus[1].toUpperCase();
  return '';
};

const extractEmbedCoords = (text = '') => {
  const match = String(text || '').match(/\[\[\[[\d.]+,(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)\]/);
  if (!match) return extractCoordsFromMapsText(text);
  return validCoords(parseCoordinate(match[2]), parseCoordinate(match[1]));
};

const parseTbmMapCoords = (text = '') => {
  const raw = String(text || '').replace(/^\)\]\}'\s*/, '');
  try {
    const json = JSON.parse(raw);
    const hits = [];
    const walk = (node, depth = 0) => {
      if (!node || depth > 14 || hits.length >= 8) return;
      if (!Array.isArray(node)) return;
      if (
        node.length >= 4 &&
        node[0] == null &&
        node[1] == null &&
        typeof node[2] === 'number' &&
        typeof node[3] === 'number'
      ) {
        const coords = validCoords(node[2], node[3]);
        if (coords) hits.push(coords);
      }
      node.forEach((item) => walk(item, depth + 1));
    };
    walk(json);
    if (hits[0]) return hits[0];
  } catch {
    // fall through to text patterns
  }
  return extractCoordsFromMapsText(text);
};

const lookupQueryCoords = async (query) => {
  const q = String(query || '').trim();
  if (!q) return null;
  const asCoords = extractCoordsFromMapsText(q);
  if (asCoords) return asCoords;

  try {
    const tbm = await fetchText(
      `https://www.google.com/search?tbm=map&hl=en&gl=in&q=${encodeURIComponent(q)}`,
      { timeoutMs: 10000 }
    );
    const fromTbm = parseTbmMapCoords(tbm.text);
    if (fromTbm) return fromTbm;
  } catch {
    // try embed next
  }

  try {
    const embed = await fetchText(
      `https://maps.google.com/maps?q=${encodeURIComponent(q)}&output=embed`,
      { timeoutMs: 10000 }
    );
    return extractEmbedCoords(embed.text);
  } catch {
    return null;
  }
};

const lookupCidCoords = async (cid) => {
  if (!cid) return null;
  try {
    const embed = await fetchText(
      `https://maps.google.com/maps?cid=${encodeURIComponent(cid)}&output=embed`,
      { timeoutMs: 10000 }
    );
    return extractEmbedCoords(embed.text);
  } catch {
    return null;
  }
};

const geocodeNominatim = async (query) => {
  const q = String(query || '').trim();
  if (!q) return null;
  const { controller, done } = withTimeout(6000);
  try {
    const response = await fetch(
      `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=${encodeURIComponent(q)}`,
      {
        headers: { 'User-Agent': 'GymSoftwareWebsite/1.0 (branch-location)' },
        signal: controller.signal,
      }
    );
    if (!response.ok) return null;
    const data = await response.json();
    const first = Array.isArray(data) ? data[0] : null;
    if (!first) return null;
    return validCoords(parseCoordinate(first.lat), parseCoordinate(first.lon));
  } catch {
    return null;
  } finally {
    done();
  }
};

const parseGoogleMapsUrl = async (rawUrl = '') => {
  const original = String(rawUrl || '').trim();
  if (!original) return null;

  const extracted = extractGoogleMapsUrl(original);
  const local =
    extractCoordsFromMapsText(original) ||
    extractCoordsFromMapsText(extracted);
  if (local) {
    return { ...local, mapsUrl: extracted || original };
  }

  let resolvedUrl = extracted;
  let resolvedText = '';
  const looksLikeUrl = /^https?:\/\//i.test(extracted) || MAPS_URL_RE.test(original) || BARE_MAPS_URL_RE.test(original);

  if (looksLikeUrl) {
    try {
      const resolved = await resolveMapsRedirects(
        /^https?:\/\//i.test(extracted) ? extracted : `https://${extracted}`
      );
      resolvedUrl = resolved.url || extracted;
      resolvedText = resolved.text || '';
      const fromResolved = extractCoordsFromMapsText(resolvedUrl);
      if (fromResolved) {
        return { ...fromResolved, mapsUrl: original };
      }
    } catch {
      resolvedUrl = extracted;
    }
  }

  const cid = extractCid(resolvedUrl) || extractCid(extracted) || extractCid(resolvedText);
  const fromCid = await lookupCidCoords(cid);
  if (fromCid) return { ...fromCid, mapsUrl: original };

  const query =
    extractMapsQuery(resolvedUrl) ||
    extractMapsQuery(extracted) ||
    (!looksLikeUrl ? original : '');
  const fromQuery = await lookupQueryCoords(query);
  if (fromQuery) return { ...fromQuery, mapsUrl: original };

  const fromNominatim = await geocodeNominatim(query);
  if (fromNominatim) return { ...fromNominatim, mapsUrl: original };

  return null;
};

module.exports = {
  extractGoogleMapsUrl,
  extractCoordsFromMapsText,
  parseGoogleMapsUrl,
};
