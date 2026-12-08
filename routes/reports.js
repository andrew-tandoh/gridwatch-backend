const express = require('express');
const pool = require('../db');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

const VALID_STATUSES = ['power_on', 'outage', 'low_voltage'];

// POST /api/reports — create a new report (logged-in)
router.post('/', authenticate, async (req, res) => {
  try {
    const { area, status, estimated_duration, notes } = req.body;

    if (!area || area.trim().length === 0) {
      return res.status(400).json({ error: 'Area is required' });
    }
    if (!status || !VALID_STATUSES.includes(status)) {
      return res.status(400).json({
        error: `status must be one of: ${VALID_STATUSES.join(', ')}`
      });
    }

    const result = await pool.query(
      `INSERT INTO outage_reports (user_id, area, status, estimated_duration, notes)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, user_id, area, status, estimated_duration, notes,
                 is_verified, created_at`,
      [
        req.user.id,
        area.trim(),
        status,
        estimated_duration || null,
        notes || null
      ]
    );

    res.status(201).json({ report: { ...result.rows[0], confirm_count: 0 } });
  } catch (err) {
    console.error('Report create error:', err);
    res.status(500).json({ error: 'Server error' });
  }
});

// GET /api/reports — public feed with filters
router.get('/', async (req, res) => {
  try {
    const { area, status, sort } = req.query;

    if (status && !VALID_STATUSES.includes(status)) {
      return res.status(400).json({
        error: `status must be one of: ${VALID_STATUSES.join(', ')}`
      });
    }

    const conditions = ['r.is_removed = FALSE'];
    const params = [];
    let i = 1;

    if (area) {
      conditions.push(`r.area ILIKE $${i++}`);
      params.push(`%${area}%`);
    }
    if (status) {
      conditions.push(`r.status = $${i++}`);
      params.push(status);
    }

    const orderBy =
      sort === 'oldest' ? 'r.created_at ASC' :
      sort === 'most_confirmed' ? 'confirm_count DESC, r.created_at DESC' :
      'r.created_at DESC';

    const result = await pool.query(
      `SELECT r.id, r.area, r.status, r.estimated_duration, r.notes,
              r.is_verified, r.created_at,
              u.full_name AS reporter_name,
              (SELECT COUNT(*) FROM report_confirmations rc WHERE rc.report_id = r.id) AS confirm_count
       FROM outage_reports r
       JOIN users u ON u.id = r.user_id
       WHERE ${conditions.join(' AND ')}
       ORDER BY ${orderBy}
       LIMIT 100`,
      params
    );

    res.json({ count: result.rows.length, reports: result.rows });
  } catch (err) {
    console.error('Report list error:', err);
    res.status(500).json({ error: 'Server error' });
  }
});

// GET /api/reports/summary — recent activity for the user's own area
// MUST be declared before /:id or Express would match "summary" as an id
router.get('/summary', authenticate, async (req, res) => {
  try {
    const hours = Math.min(parseInt(req.query.hours) || 24, 168);

    const userResult = await pool.query(
      'SELECT suburb, city FROM users WHERE id = $1',
      [req.user.id]
    );
    if (userResult.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }
    const { suburb, city } = userResult.rows[0];
    if (!suburb && !city) {
      return res.status(400).json({
        error: 'Set your city or suburb in your profile first'
      });
    }

    const areaFilters = [];
    const params = [];
    let i = 1;
    if (suburb) {
      areaFilters.push(`r.area ILIKE $${i++}`);
      params.push(`%${suburb}%`);
    }
    if (city) {
      areaFilters.push(`r.area ILIKE $${i++}`);
      params.push(`%${city}%`);
    }
    params.push(hours);
    const hoursPlaceholder = `$${i}`;

    const result = await pool.query(
      `SELECT r.id, r.area, r.status, r.estimated_duration, r.notes,
              r.is_verified, r.created_at,
              u.full_name AS reporter_name,
              (SELECT COUNT(*) FROM report_confirmations rc WHERE rc.report_id = r.id) AS confirm_count
       FROM outage_reports r
       JOIN users u ON u.id = r.user_id
       WHERE r.is_removed = FALSE
         AND (${areaFilters.join(' OR ')})
         AND r.created_at >= NOW() - INTERVAL '1 hour' * ${hoursPlaceholder}
       ORDER BY r.created_at DESC`,
      params
    );

    const by_status = { power_on: 0, outage: 0, low_voltage: 0 };
    for (const row of result.rows) {
      if (by_status[row.status] !== undefined) by_status[row.status]++;
    }

    res.json({
      area: { suburb, city },
      hours,
      total_reports: result.rows.length,
      by_status,
      reports: result.rows
    });
  } catch (err) {
    console.error('Summary error:', err);
    res.status(500).json({ error: 'Server error' });
  }
});

// GET /api/reports/:id — single report
router.get('/:id', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT r.id, r.area, r.status, r.estimated_duration, r.notes,
              r.is_verified, r.created_at,
              u.full_name AS reporter_name,
              (SELECT COUNT(*) FROM report_confirmations rc WHERE rc.report_id = r.id) AS confirm_count
       FROM outage_reports r
       JOIN users u ON u.id = r.user_id
       WHERE r.id = $1 AND r.is_removed = FALSE`,
      [req.params.id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Report not found' });
    }
    res.json({ report: result.rows[0] });
  } catch (err) {
    console.error('Report get error:', err);
    res.status(500).json({ error: 'Server error' });
  }
});

// POST /api/reports/:id/confirm — upvote (one per user per report)
router.post('/:id/confirm', authenticate, async (req, res) => {
  try {
    const reportId = parseInt(req.params.id, 10);
    if (Number.isNaN(reportId)) {
      return res.status(400).json({ error: 'Invalid report id' });
    }

    const exists = await pool.query(
      'SELECT id FROM outage_reports WHERE id = $1 AND is_removed = FALSE',
      [reportId]
    );
    if (exists.rows.length === 0) {
      return res.status(404).json({ error: 'Report not found' });
    }

    try {
      await pool.query(
        'INSERT INTO report_confirmations (report_id, user_id) VALUES ($1, $2)',
        [reportId, req.user.id]
      );
    } catch (err) {
      if (err.code === '23505') {
        // UNIQUE violation — this user already confirmed
        return res.status(409).json({ error: 'You already confirmed this report' });
      }
      throw err;
    }

    const countResult = await pool.query(
      'SELECT COUNT(*)::int AS confirm_count FROM report_confirmations WHERE report_id = $1',
      [reportId]
    );

    res.json({
      message: 'Report confirmed',
      confirm_count: countResult.rows[0].confirm_count
    });
  } catch (err) {
    console.error('Confirm error:', err);
    res.status(500).json({ error: 'Server error' });
  }
});

module.exports = router;