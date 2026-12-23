import axios from 'axios';
import { getApiBaseUrl, resolveApiUrl } from '../config/apiBase';
import { branchGetter, roleGetter } from './branchBridge';
import { isTrainerOnShift, setTrainerOnShift } from './shiftBridge';

const notifyUnexpectedLogout = (token, reason) => {
  if (!token || !isTrainerOnShift()) return;
  try {
    fetch(resolveApiUrl('/api/trainer-attendance/unexpected-logout'), {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ reason, token }),
      keepalive: true,
    }).catch(() => {});
  } catch {
    // ignore
  }
};

const api = axios.create({
  baseURL: getApiBaseUrl(),
  timeout: 60000,
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  const role = roleGetter();
  const branch = branchGetter();
  if (role === 'OWNER' && branch && branch !== 'ALL' && !config.headers['X-Branch-Id']) {
    config.headers['X-Branch-Id'] = branch;
  }
  return config;
});

const AUTH_PUBLIC_PATHS = ['/auth/login', '/auth/signup', '/auth/forgot-password', '/auth/reset-password'];

const isAuthPublicPath = (url) => AUTH_PUBLIC_PATHS.some((p) => String(url).includes(p));

api.interceptors.response.use(
  (res) => res,
  (error) => {
    const url = String(error.config?.url || '');
    if (url.includes('/unexpected-logout') || isAuthPublicPath(url)) {
      return Promise.reject(error);
    }
    // A missing response means a network/CORS/proxy failure, not an auth
    // failure. Clearing the session here would log users out whenever the
    // API restarts mid-request (common right after a deploy).
    if (error.response?.status === 401 && localStorage.getItem('token')) {
      const path = window.location.pathname;
      if (!path.startsWith('/login') && !path.startsWith('/signup')) {
        const token = localStorage.getItem('token');
        notifyUnexpectedLogout(token, 'session-expired');
        setTrainerOnShift(false);
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        window.location.href = '/login';
      }
    }
    return Promise.reject(error);
  }
);

export default api;
