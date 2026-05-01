const express = require('express');
const router = express.Router();
const supabase = require('../lib/supabase');

router.post('/auth/signup', async (req, res) => {
  try {
    const { email, password, fullName, role } = req.body;
    
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    // Bypass rate limits by using the service key's admin API
    const { data, error } = await supabase.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: {
        full_name: fullName || '',
        role: role || 'citizen'
      }
    });

    if (error) {
      return res.status(400).json({ error: error.message });
    }

    res.status(201).json({ message: 'User created successfully', user: data.user });
  } catch (err) {
    console.error('Signup bypass error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
