require('dotenv').config();
const express = require('express');
const cors = require('cors');

const subscribeRoutes = require('./routes/subscribe');
const alertRoutes = require('./routes/alerts');
const reportRoutes = require('./routes/reports');
const notifyRoutes = require('./routes/notify');
const adminRoutes = require('./routes/admin');
const feedsRoutes = require('./routes/feeds');
const authRoutes = require('./routes/auth');
const { startAggregator } = require('./services/aggregator');
const app = express();
const PORT = process.env.PORT || 5000;

const allowedOrigins = [
  process.env.FRONTEND_URL,
  'http://localhost:5173',
  'http://127.0.0.1:5173',
].filter(Boolean);

const corsOptions = {
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
    return callback(null, true);
  },
  credentials: true,
  methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  optionsSuccessStatus: 204,
};

app.use(cors(corsOptions));
app.options(/.*/, cors(corsOptions));
app.use(express.json());

// Health check
app.get('/', (req, res) => {
  res.json({ status: 'ok', service: 'disaster-management-backend' });
});

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Routes
app.use('/api', subscribeRoutes);
app.use('/api', alertRoutes);
app.use('/api', reportRoutes);
app.use('/api', notifyRoutes);
app.use('/api', adminRoutes);
app.use('/api', feedsRoutes);
app.use('/api', authRoutes);

// Start background aggregator
startAggregator();
app.listen(PORT, () => {
  console.log(`🚀 Backend server running on port ${PORT}`);
});

