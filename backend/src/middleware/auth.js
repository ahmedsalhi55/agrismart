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
