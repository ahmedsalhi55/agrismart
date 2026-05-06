import express from 'express';
import { body, validationResult } from 'express-validator';
import { pool } from '../db.js';
import { requireAuth } from '../middleware/auth.js';

const router = express.Router();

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

/** Postgres unique violation on username (same pattern as auth/register). */
function duplicateFieldFromPgError(error) {
  const constraint = String(error?.constraint ?? '');
  const detail = String(error?.detail ?? '');
  if (constraint.includes('username') || /\(username\)=/i.test(detail)) return 'username';
  return null;
}

const profileRules = [
  body('username')
    .isLength({ min: 2, max: 80 })
    .withMessage('Username must be between 2 and 80 characters')
    .trim(),
];

/**
 * GET /api/users/profile — current user (id, email, username).
 */
router.get('/profile', requireAuth, async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT id, email, username FROM users WHERE id = $1',
      [req.user.userId]
    );
    if (!result.rows.length) {
      return res.status(404).json({ error: 'User not found' });
    }
    return res.json({ user: result.rows[0] });
  } catch (error) {
    console.error('Profile read error:', error.message);
    return res.status(500).json({ error: 'Server error' });
  }
});

/**
 * PUT /api/users/profile — update display username for the authenticated user.
 */
router.put('/profile', requireAuth, profileRules, handleValidationErrors, async (req, res) => {
  try {
    const { username } = req.body;
    const result = await pool.query(
      'UPDATE users SET username = $1 WHERE id = $2 RETURNING id, email, username',
      [username, req.user.userId]
    );
    if (!result.rows.length) {
      return res.status(404).json({ error: 'User not found' });
    }
    return res.json({ user: result.rows[0] });
  } catch (error) {
    if (error.code === '23505') {
      const duplicateField = duplicateFieldFromPgError(error);
      return res.status(400).json({
        error: 'Email or username already exists',
        duplicateField,
      });
    }
    console.error('Profile update error:', error.message);
    return res.status(500).json({ error: 'Server error' });
  }
});

export default router;
