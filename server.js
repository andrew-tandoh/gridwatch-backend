const express = require('express');
const cors = require('cors');
require('dotenv').config();
const pool = require('./db');

const app = express();
const allowedOrigins = [
  'http://localhost:5500',
  'http://127.0.0.1:5500',
  'https://andrew-tandoh.github.io'
];

app.use(cors({
  origin: function (origin, callback) {
    // Allow requests with no origin (curl, Postman, server-to-server)
    if (!origin) return callback(null, true);
    if (allowedOrigins.includes(origin)) {
      return callback(null, true);
    }
    console.warn('Blocked CORS origin:', origin);
    callback(null, false); // Return 200 without CORS headers instead of throwing
  },
  credentials: false
}));

app.use(express.json());

app.use('/api/auth', require('./routes/auth'));

app.use('/api/profile', require('./routes/profile'));

app.use('/api/reports', require('./routes/reports'));

app.use('/api/tips', require('./routes/tips'));



app.use('/api/admin', require('./routes/admin'));

app.get('/api/health', async (req, res) => {
  try {
    const result = await pool.query('SELECT NOW()');
    res.json({ status: 'ok', time: result.rows[0].now });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log(`Server running on port ${PORT}`));