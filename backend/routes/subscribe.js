const express = require('express');
const router = express.Router();
const supabase = require('../lib/supabase');

// POST /api/subscribe — save push subscription
router.post('/subscribe', async (req, res) => {
  try {
    const subscription = req.body;

    if (!subscription || !subscription.endpoint) {
      return res.status(400).json({ error: 'Invalid subscription object' });
    }

    const { data, error } = await supabase
      .from('push_subscriptions')
      .insert([{ subscription }])
      .select();

    if (error) {
      console.error('Subscribe error:', error);
      return res.status(500).json({ error: error.message });
    }

    res.status(201).json({ message: 'Subscription saved', data });
  } catch (err) {
    console.error('Subscribe error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
