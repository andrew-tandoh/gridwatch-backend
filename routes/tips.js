const express = require('express');
const pool = require('../db');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

const VALID_CATEGORIES = ['safety', 'energy_saving', 'battery_care', 'general'];

// GET /api/tips — public list with optional category filter + search
router.get('/', async (req, res) => {
  try {
    const { category, search } = req.query;

    if (category && !VALID_CATEGORIES.includes(category)) {
      return res.status(400).json({
        error: `category must be one of: ${VALID_CATEGORIES.join(', ')}`
      });
    }

    const conditions = [];
    const params = [];
    let i = 1;

    if (category) {
      conditions.push(`category = $${i++}`);
      params.push(category);
    }
    if (search) {
      conditions.push(`(title ILIKE $${i} OR content ILIKE $${i})`);
      params.push(`%${search}%`);
      i++;
    }

    const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

    const result = await pool.query(
      `SELECT id, title, content, category, is_official, created_at, updated_at
       FROM tips
       ${whereClause}
       ORDER BY is_official DESC, created_at DESC`,
      params
    );

    res.json({ count: result.rows.length, tips: result.rows });
  } catch (err) {
    console.error('Tips list error:', err);
    res.status(500).json({ error: 'Server error' });
  }
});

// GET /api/tips/bookmarks — the logged-in user's bookmarked tips
// MUST be declared before /:id
router.get('/bookmarks', authenticate, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT t.id, t.title, t.content, t.category, t.is_official, t.created_at,
              tb.created_at AS bookmarked_at
       FROM tip_bookmarks tb
       JOIN tips t ON t.id = tb.tip_id
       WHERE tb.user_id = $1
       ORDER BY tb.created_at DESC`,
      [req.user.id]
    );
    res.json({ count: result.rows.length, tips: result.rows });
  } catch (err) {
    console.error('Bookmarks list error:', err);
    res.status(500).json({ error: 'Server error' });
  }
});

// POST /api/tips/:id/bookmark — bookmark a tip
router.post('/:id/bookmark', authenticate, async (req, res) => {
  try {
    const tipId = parseInt(req.params.id, 10);
    if (Number.isNaN(tipId)) {
      return res.status(400).json({ error: 'Invalid tip id' });
    }

    const exists = await pool.query('SELECT id FROM tips WHERE id = $1', [tipId]);
    if (exists.rows.length === 0) {
      return res.status(404).json({ error: 'Tip not found' });
    }

    try {
      await pool.query(
        'INSERT INTO tip_bookmarks (user_id, tip_id) VALUES ($1, $2)',
        [req.user.id, tipId]
      );
    } catch (err) {
      if (err.code === '23505') {
        return res.status(409).json({ error: 'Tip already bookmarked' });
      }
      throw err;
    }

    res.status(201).json({ message: 'Tip bookmarked' });
  } catch (err) {
    console.error('Bookmark error:', err);
    res.status(500).json({ error: 'Server error' });
  }
});

// DELETE /api/tips/:id/bookmark — remove a bookmark
router.delete('/:id/bookmark', authenticate, async (req, res) => {
  try {
    const tipId = parseInt(req.params.id, 10);
    if (Number.isNaN(tipId)) {
      return res.status(400).json({ error: 'Invalid tip id' });
    }

    const result = await pool.query(
      'DELETE FROM tip_bookmarks WHERE user_id = $1 AND tip_id = $2 RETURNING id',
      [req.user.id, tipId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Bookmark not found' });
    }

    res.json({ message: 'Bookmark removed' });
  } catch (err) {
    console.error('Unbookmark error:', err);
    res.status(500).json({ error: 'Server error' });
  }
});

module.exports = router;