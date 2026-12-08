const express = require('express');
const pool = require('../db');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

const VALID_BACKUP_SETUPS = ['inverter', 'solar', 'power_bank', 'none'];

// GET /api/profile — return the logged-in user's profile
router.get('/', authenticate, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT id, email, full_name, role, city, suburb, backup_setup, created_at, updated_at
       FROM users WHERE id = $1`,
      [req.user.id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }
    res.json({ user: result.rows[0] });
  } catch (err) {
    console.error('Profile GET error:', err);
    res.status(500).json({ error: 'Server error' });
  }
});

// PUT /api/profile — update the logged-in user's profile
router.put('/', authenticate, async (req, res) => {
  try {
    const { full_name, city, suburb, backup_setup } = req.body;

    // Validate backup_setup if provided
    if (backup_setup !== undefined && !VALID_BACKUP_SETUPS.includes(backup_setup)) {
      return res.status(400).json({
        error: `backup_setup must be one of: ${VALID_BACKUP_SETUPS.join(', ')}`
      });
    }

    // Build the UPDATE dynamically so only provided fields are changed
    const updates = [];
    const values = [];
    let i = 1;

    if (full_name !== undefined) {
      updates.push(`full_name = $${i++}`);
      values.push(full_name);
    }
    if (city !== undefined) {
      updates.push(`city = $${i++}`);
      values.push(city);
    }
    if (suburb !== undefined) {
      updates.push(`suburb = $${i++}`);
      values.push(suburb);
    }
    if (backup_setup !== undefined) {
      updates.push(`backup_setup = $${i++}`);
      values.push(backup_setup);
    }

    if (updates.length === 0) {
      return res.status(400).json({ error: 'No fields to update' });
    }

    // Always bump updated_at
    updates.push(`updated_at = CURRENT_TIMESTAMP`);

    values.push(req.user.id);
    const idPlaceholder = `$${i}`;

    const result = await pool.query(
      `UPDATE users SET ${updates.join(', ')}
       WHERE id = ${idPlaceholder}
       RETURNING id, email, full_name, role, city, suburb, backup_setup, created_at, updated_at`,
      values
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }
    res.json({ user: result.rows[0] });
  } catch (err) {
    console.error('Profile PUT error:', err);
    res.status(500).json({ error: 'Server error' });
  }
});

module.exports = router;