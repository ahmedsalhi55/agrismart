import express from 'express';
import crypto from 'crypto';
import { body, validationResult } from 'express-validator';
import { pool } from '../db.js';
import { hashPassword, verifyPassword } from '../utils/password.js';
import { sendResetEmail } from '../utils/email.js';
import { signJwt } from '../utils/jwt.js';

const router = express.Router();

function maskEmail(email) {
  const [name, domain] = String(email ?? '').split('@');
  if (!name || !domain) return 'unknown';
  if (name.length <= 2) return `${name[0] ?? '*'}*@${domain}`;
  return `${name.slice(0, 2)}***@${domain}`;
}

function handleValidationErrors(req, res, next) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(422).json({
      error: 'VALIDATION_ERROR',
      details: errors.array().map((e) => ({ field: e.path, message: e.msg })),
    });
  }
  next();
}

/** Postgres unique violation: distinguish email vs username (same error code for both). */
function duplicateFieldFromPgError(error) {
  const constraint = String(error?.constraint ?? '');
  const detail = String(error?.detail ?? '');
  if (constraint.includes('email') || /\(email\)=/i.test(detail)) return 'email';
  if (constraint.includes('username') || /\(username\)=/i.test(detail)) return 'username';
  return null;
}

const registerRules = [
  body('email').isEmail().withMessage('Invalid email format').normalizeEmail(),
  body('username')
    .isLength({ min: 2, max: 50 })
    .withMessage('Username must be between 2 and 50 characters')
    .trim(),
  body('password')
    .isLength({ min: 8 })
    .withMessage('Password must be at least 8 characters')
    .matches(/[a-zA-Z]/)
    .withMessage('Password must contain at least one letter')
    .matches(/[0-9]/)
    .withMessage('Password must contain at least one number'),
];

const loginRules = [
  body('email').isEmail().withMessage('Invalid email format').normalizeEmail(),
  body('password').notEmpty().withMessage('Password is required'),
];

const forgotRules = [
  body('email').isEmail().withMessage('Invalid email format').normalizeEmail(),
];

const resetRules = [
  body('email').isEmail().withMessage('Invalid email format').normalizeEmail(),
  body('code')
    .notEmpty()
    .withMessage('Reset code is required')
    .trim()
    .customSanitizer((value) => String(value ?? '').replace(/\D/g, ''))
    .isLength({ min: 6, max: 6 })
    .withMessage('Reset code must be 6 digits'),
  body('newPassword')
    .isLength({ min: 8 })
    .withMessage('Password must be at least 8 characters')
    .matches(/[a-zA-Z]/)
    .withMessage('Password must contain at least one letter')
    .matches(/[0-9]/)
    .withMessage('Password must contain at least one number'),
];

router.post('/register', registerRules, handleValidationErrors, async (req, res) => {
  try {
    const { email, username, password } = req.body;
    const passwordHash = await hashPassword(password);
    const roleResult = await pool.query('SELECT id FROM roles WHERE name = $1', ['farmer']);
    const roleId = roleResult.rows[0]?.id || null;
    const result = await pool.query(
      'INSERT INTO users (email, username, password_hash, role_id) VALUES ($1, $2, $3, $4) RETURNING id, email, username',
      [email, username, passwordHash, roleId]
    );
    return res.json({ user: result.rows[0] });
  } catch (error) {
    if (error.code === '23505') {
      const duplicateField = duplicateFieldFromPgError(error);
      return res.status(400).json({
        error: 'Email or username already exists',
        duplicateField,
      });
    }
    console.error('Register error:', error.message);
    return res.status(500).json({ error: 'Server error' });
  }
});

router.post('/login', loginRules, handleValidationErrors, async (req, res) => {
  try {
    const { email, password } = req.body;
    const result = await pool.query('SELECT * FROM users WHERE email = $1', [email]);
    const user = result.rows[0];
    if (!user) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }
    const valid = await verifyPassword(password, user.password_hash);
    if (!valid) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }
    const token = signJwt({
      userId: user.id,
      ...(user.username ? { username: user.username } : {}),
    });
    return res.json({
      token,
      user: { id: user.id, email: user.email, username: user.username },
    });
  } catch (error) {
    console.error('Login error:', error.message);
    return res.status(500).json({ error: 'Server error' });
  }
});

router.post('/password/forgot', forgotRules, handleValidationErrors, async (req, res) => {
  try {
    const { email } = req.body;
    const result = await pool.query('SELECT id FROM users WHERE email = $1', [email]);
    const user = result.rows[0];
    if (!user) {
      return res.json({ ok: true });
    }
    const code = String(crypto.randomInt(100000, 999999));
    const updateResult = await pool.query(
      "UPDATE users SET reset_token = $1, reset_token_expires_at = NOW() + INTERVAL '15 minutes' WHERE id = $2 RETURNING reset_token_expires_at, NOW() AS server_now",
      [code, user.id]
    );
    const timing = updateResult.rows[0];
    console.info('Password reset code issued', {
      email: maskEmail(email),
      expiresAt: timing?.reset_token_expires_at,
      serverNow: timing?.server_now,
    });
    res.json({ ok: true });
    void sendResetEmail(email, code).catch((err) => {
      console.error('Forgot password: email send failed', err.message);
    });
  } catch (error) {
    console.error('Forgot password error:', error.message);
    return res.status(500).json({ error: 'Server error' });
  }
});

router.post('/password/reset', resetRules, handleValidationErrors, async (req, res) => {
  try {
    const { email, code, newPassword } = req.body;
    const normalizedCode = String(code ?? '').replace(/\D/g, '');
    const validationResult = await pool.query(
      'SELECT id, reset_token, reset_token_expires_at, reset_token = $2 AS is_code_match, reset_token_expires_at > NOW() AS is_not_expired, NOW() AS server_now FROM users WHERE email = $1',
      [email, normalizedCode]
    );
    const candidate = validationResult.rows[0];
    if (!candidate || !candidate.is_code_match || !candidate.is_not_expired) {
      console.warn('Password reset rejected', {
        email: maskEmail(email),
        hasUser: Boolean(candidate),
        hasStoredToken: Boolean(candidate?.reset_token),
        codeMatched: Boolean(candidate?.is_code_match),
        isNotExpired: Boolean(candidate?.is_not_expired),
        expiresAt: candidate?.reset_token_expires_at,
        serverNow: candidate?.server_now,
      });
      return res.status(400).json({ error: 'Invalid or expired code' });
    }
    const passwordHash = await hashPassword(newPassword);
    await pool.query(
      'UPDATE users SET password_hash = $1, reset_token = NULL, reset_token_expires_at = NULL WHERE id = $2',
      [passwordHash, candidate.id]
    );
    return res.json({ ok: true });
  } catch (error) {
    console.error('Reset password error:', error.message);
    return res.status(500).json({ error: 'Server error' });
  }
});

export default router;
