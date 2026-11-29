function isLocalOrigin(url = '') {
  try {
    const parsed = new URL(url);
    return parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
  } catch {
    return /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(String(url || '').trim());
  }
}

/**
 * Resolves the base URL for QR codes and shareable links.
 * Prefers the server's PUBLIC_URL (qrBaseUrl). If the server ever returned a localhost
 * fallback while the app is open on a deployed domain, uses the deployed browser origin instead.
 */
export function resolveClientQrBaseUrl(serverBaseUrl = '', browserOrigin = '') {
  const cleanServer = String(serverBaseUrl || '').trim().replace(/\/+$/, '');
  const cleanBrowser = String(browserOrigin || '').trim().replace(/\/+$/, '');

  if (cleanServer && !isLocalOrigin(cleanServer)) {
    return cleanServer;
  }
  if (cleanBrowser && !isLocalOrigin(cleanBrowser)) {
    return cleanBrowser;
  }
  return cleanServer || cleanBrowser || 'http://localhost:3001';
}
