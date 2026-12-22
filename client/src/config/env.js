/**
 * Centralized frontend API and WebSocket URL configuration.
 * Normalizes trailing slashes, prevents duplicate /api/api paths,
 * and fails loudly in production if VITE_API_URL is missing.
 */
export function normalizeApiUrl(rawUrl, isProd = import.meta.env.PROD) {
  const trimmed = (rawUrl || '').trim().replace(/\/+$/, '');

  if (!trimmed) {
    if (isProd) {
      throw new Error(
        'Missing VITE_API_URL in production build. Set VITE_API_URL=https://<backend-host>/api in Render.'
      );
    }
    return '/api';
  }

  // Collapse any trailing /api/api to /api, or append /api if missing
  const withoutApi = trimmed.replace(/(\/api)+$/i, '');
  return `${withoutApi}/api`;
}

export function normalizeWsUrl(rawWsUrl, rawApiUrl, isProd = import.meta.env.PROD) {
  const trimmedWs = (rawWsUrl || '').trim().replace(/\/+$/, '');
  if (trimmedWs) {
    return trimmedWs.replace(/\/ws$/i, '');
  }

  const trimmedApi = (rawApiUrl || '').trim().replace(/\/+$/, '');
  if (trimmedApi && /^https?:\/\//i.test(trimmedApi)) {
    return trimmedApi
      .replace(/^http:/i, 'ws:')
      .replace(/^https:/i, 'wss:')
      .replace(/(\/api)+$/i, '');
  }

  if (isProd) {
    throw new Error(
      'Missing VITE_WS_URL in production build. Set VITE_WS_URL=wss://<backend-host> in Render.'
    );
  }

  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}`;
}

export function getApiBaseUrl() {
  return normalizeApiUrl(import.meta.env.VITE_API_URL, import.meta.env.PROD);
}

export function getWsBaseUrl() {
  return normalizeWsUrl(
    import.meta.env.VITE_WS_URL,
    import.meta.env.VITE_API_URL,
    import.meta.env.PROD
  );
}
