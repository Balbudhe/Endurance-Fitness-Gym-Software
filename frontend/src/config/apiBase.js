const trimSlash = (value) => String(value || '').trim().replace(/\/+$/, '');

export const getApiBaseUrl = () => {
  const configured = trimSlash(import.meta.env.VITE_API_URL);
  if (!configured) return '/api';
  return configured.endsWith('/api') ? configured : `${configured}/api`;
};

export const resolveApiUrl = (pathOrUrl = '') => {
  const value = String(pathOrUrl || '').trim();
  if (!value) return '';

  const base = getApiBaseUrl();

  if (/^https?:\/\//i.test(value)) {
    try {
      const url = new URL(value);
      if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
        return `${base}${url.pathname.replace(/^\/api/, '')}${url.search}`;
      }
    } catch {
      return value;
    }
    return value;
  }

  if (value === '/api') return base;
  if (value.startsWith('/api/')) return `${base}${value.slice(4)}`;
  if (value.startsWith('/')) return `${base}${value}`;
  return `${base}/${value}`;
};

export const toApiPath = (src) => {
  if (!src) return null;
  const value = String(src).trim();
  if (!value) return null;

  if (/^https?:\/\//i.test(value)) {
    try {
      const url = new URL(value);
      if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
        return url.pathname.replace(/^\/api\/?/, '') + url.search;
      }
    } catch {
      return value;
    }
    return value;
  }

  return value.replace(/^\/?api\//, '');
};
