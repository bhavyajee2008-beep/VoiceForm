import crypto from 'node:crypto';

const TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function getSecret() {
  return process.env.SESSION_SECRET || 'voiceform-dev-session-secret';
}

export function getAdminCredentials() {
  return {
    username: process.env.ADMIN_USERNAME || 'admin',
    password: process.env.ADMIN_PASSWORD || 'voiceform123'
  };
}

export function verifyCredentials(username, password) {
  const expected = getAdminCredentials();
  const uMatch = String(username || '').trim() === expected.username;
  const pMatch = String(password || '') === expected.password;
  return uMatch && pMatch;
}

export function createToken(username) {
  const payload = Buffer.from(
    JSON.stringify({
      sub: username,
      role: 'institution',
      exp: Date.now() + TOKEN_TTL_MS
    }),
    'utf8'
  ).toString('base64url');

  const signature = crypto
    .createHmac('sha256', getSecret())
    .update(payload)
    .digest('base64url');

  return `${payload}.${signature}`;
}

export function verifyToken(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) {
    return null;
  }
  const [payload, signature] = token.split('.');
  if (!payload || !signature) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSecret())
    .update(payload)
    .digest('base64url');

  const sigBuf = Buffer.from(signature);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!decoded.exp || Date.now() > decoded.exp) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

export function requireAdmin(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const user = verifyToken(token);
  if (!user) {
    return res.status(401).json({ error: 'Unauthorized. Please log in as an institution admin.' });
  }
  req.admin = user;
  next();
}
