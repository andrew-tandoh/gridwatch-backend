const express = require('express');
const pool = require('../db');
const { authenticate, requireAdmin } = require('../middleware/auth');

const router = express.Router();

// Apply both middlewares to EVERY route in this file
router.use(authenticate, requireAdmin);

const VALID_STATUSES = ['power_on', 'outage', 'low_voltage'];
const VALID_CATEGORIES = ['safety', 'energy_saving', 'battery_care', 'general'];

// ----------------------------------------------------------------------------
// METRICS
// GET /api/admin/metrics
// ----------------------------------------------------------------------------
router.get('/metrics', async (req, res) => {
  try {
    const [totalReports, activeAreas, totalUsers, totalTips, verifiedReports] =
      await Promise.all([
        pool.query('SELECT COUNT(*)::int AS c FROM outage_reports WHERE is_removed = FALSE'),
        pool.query(
          `SELECT COUNT(DISTINCT LOWER(area))::int AS c
           FROM outage_reports
           WHERE is_removed = FALSE
             AND status IN ('outage', 'low_voltage')
             AND created_at >= NOW() - INTERVAL '24 hours'`
        ),
        pool.query('SELECT COUNT(*)::int AS c FROM users'),
        pool.query('SELECT COUNT(*)::int AS c FROM tips'),
        pool.query('SELECT COUNT(*)::int AS c FROM outage_reports WHERE is_verified = TRUE AND is_removed = FALSE')
      ]);

    res.json({
      total_reports: totalReports.rows[0].c,
      active_outage_areas: activeAreas.rows[0].c,
      registered_users: totalUsers.rows[0].c,
      total_tips: totalTips.rows[0].c,
      verified_reports: verifiedReports.rows[0].c
    });
  } catch (err) {
    console.error('Metrics error:', err);
    res.status(500).json({ error: 'Server error' });
  }
});

// ----------------------------------------------------------------------------
// REPORT MODERATION
// PATCH /api/admin/reports/:id/verify
// ----------------------------------------------------------------------------
router.patch('/reports/:id/verify', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (Number.isNaN(id)) return res.status(400).json({ error: 'Invalid report id' });

    const result = await pool.query(
      `UPDATE outage_reports
       SET is_verified = TRUE
       WHERE id = $1 AND is_removed = FALSE
       RETURNING id, area, status, is_verified, is_removed, created_at`,
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Report not found or already removed' });
    }
    res.json({ report: result.rows[0] });
  } catch (err) {
    console.error('Verify error:', err);
    res.status(500).json({ error: 'Server error' });
  }
});

// PATCH /api/admin/reports/:id/remove
// Soft-delete: keeps the row, hides it from public feeds
router.patch('/reports/:id/remove', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (Number.isNaN(id)) return res.status(400).json({ error: 'Invalid report id' });

    const result = await pool.query(
      `UPDATE outage_reports
       SET is_removed = TRUE
       WHERE id = $1 AND is_removed = FALSE
       RETURNING id, area, status, is_verified, is_removed`,
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Report not found or already removed' });
    }
    res.json({ report: result.rows[0] });
  } catch (err) {
    console.error('Remove error:', err);
    res.status(500).json({ error: 'Server error' });
  }
});

// PATCH /api/admin/reports/:id/restore  (optional — undo a soft delete)
router.patch('/reports/:id/restore', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (Number.isNaN(id)) return res.status(400).json({ error: 'Invalid report id' });

    const result = await pool.query(
      `UPDATE outage_reports
       SET is_removed = FALSE
       WHERE id = $1 AND is_removed = TRUE
       RETURNING id, area, status, is_verified, is_removed`,
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Report not found or not removed' });
    }
    res.json({ report: result.rows[0] });
  } catch (err) {
    console.error('Restore error:', err);
    res.status(500).json({ error: 'Server error' });
  }
});

// ----------------------------------------------------------------------------
// ADVISORY (TIP) MANAGEMENT
// POST /api/admin/tips
// ----------------------------------------------------------------------------
router.post('/tips', async (req, res) => {
  try {
    const { title, content, category } = req.body;

    if (!title || title.trim().length === 0) {
      return res.status(400).json({ error: 'Title is required' });
    }
    if (!content || content.trim().length === 0) {
      return res.status(400).json({ error: 'Content is required' });
    }
    if (!category || !VALID_CATEGORIES.includes(category)) {
      return res.status(400).json({
        error: `category must be one of: ${VALID_CATEGORIES.join(', ')}`
      });
    }

    const result = await pool.query(
      `INSERT INTO tips (title, content, category, is_official, created_by)
       VALUES ($1, $2, $3, TRUE, $4)
       RETURNING id, title, content, category, is_official, created_by, created_at`,
      [title.trim(), content.trim(), category, req.user.id]
    );

    res.status(201).json({ tip: result.rows[0] });
  } catch (err) {
    console.error('Admin tip create error:', err);
    res.status(500).json({ error: 'Server error' });
  }
});

// PUT /api/admin/tips/:id
// ----------------------------------------------------------------------------
router.put('/tips/:id', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (Number.isNaN(id)) return res.status(400).json({ error: 'Invalid tip id' });

    const { title, content, category } = req.body;

    if (category !== undefined && !VALID_CATEGORIES.includes(category)) {
      return res.status(400).json({
        error: `category must be one of: ${VALID_CATEGORIES.join(', ')}`
      });
    }

    const updates = [];
    const values = [];
    let i = 1;

    if (title !== undefined) {
      if (title.trim().length === 0) {
        return res.status(400).json({ error: 'Title cannot be empty' });
      }
      updates.push(`title = $${i++}`);
      values.push(title.trim());
    }
    if (content !== undefined) {
      if (content.trim().length === 0) {
        return res.status(400).json({ error: 'Content cannot be empty' });
      }
      updates.push(`content = $${i++}`);
      values.push(content.trim());
    }
    if (category !== undefined) {
      updates.push(`category = $${i++}`);
      values.push(category);
    }
    if (updates.length === 0) {
      return res.status(400).json({ error: 'No fields to update' });
    }

    updates.push(`updated_at = CURRENT_TIMESTAMP`);
    values.push(id);
    const idPlaceholder = `$${i}`;

    const result = await pool.query(
      `UPDATE tips SET ${updates.join(', ')}
       WHERE id = ${idPlaceholder}
       RETURNING id, title, content, category, is_official, created_at, updated_at`,
      values
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Tip not found' });
    }
    res.json({ tip: result.rows[0] });
  } catch (err) {
    console.error('Admin tip update error:', err);
    res.status(500).json({ error: 'Server error' });
  }
});

// DELETE /api/admin/tips/:id  (optional — hard delete)
// ----------------------------------------------------------------------------
router.delete('/tips/:id', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (Number.isNaN(id)) return res.status(400).json({ error: 'Invalid tip id' });

    const result = await pool.query('DELETE FROM tips WHERE id = $1 RETURNING id', [id]);
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Tip not found' });
    }
    res.json({ message: 'Tip deleted', id: result.rows[0].id });
  } catch (err) {
    console.error('Admin tip delete error:', err);
    res.status(500).json({ error: 'Server error' });
  }
});

module.exports = router;