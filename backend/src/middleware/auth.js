import { verifyJwt } from '../utils/jwt.js';

export function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.replace('Bearer ', '').trim();
  if (!token) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  try {
    req.user = verifyJwt(token);
    return next();
  } catch (error) {
    return res.status(401).json({ error: 'Invalid token' });
  }
}

/**
 * Token optional: a valid token sets req.user; no token — or a bad or expired one —
 * continues as a guest. Used where guests are allowed (photo analysis), so a farmer
 * whose session expired is never blocked from checking a leaf.
 */
export function optionalAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.replace('Bearer ', '').trim();
  if (token) {
    try {
      req.user = verifyJwt(token);
    } catch {
      req.user = undefined;
    }
  }
  return next();
}
