const express = require('express');
const mongoose = require('mongoose');
const path = require('path');
const session = require('express-session');
const bcrypt = require('bcryptjs');

const User = require('./models/user');
const Submission = require('./models/submission');

const app = express();

// ---------- Core middleware ----------
app.use(express.json());

// Sessions: this sets a signed cookie; req.session persists across requests
app.use(
  session({
    secret: 'dev-secret-change-me', // change in real apps / use env var
    resave: false,
    saveUninitialized: false,
    cookie: { httpOnly: true, maxAge: 1000 * 60 * 60 * 8 } // 8 hours
  })
);

// ---------- MongoDB connection ----------
mongoose.connect('mongodb://127.0.0.1:27017/gated_form_demo')

  .then(() => console.log('✅ Connected to MongoDB'))
  .catch(err => console.error('❌ MongoDB connection error:', err));

  // Serve other static files (register.html, login.html, assets)
app.use(express.static(path.join(__dirname, 'public')));

// ---------- Protect the form page (HTML route) ----------
app.get('/form.html', ( req, res) => {
  // If not logged in, send them to login page
  if (!req.session.userId) {
    return res.redirect('/login.html');
  }
  // If logged in, serve the file
  return res.sendFile(path.join(__dirname, 'public', 'form.html'));
});


// ---------- Auth APIs ----------

// Register: POST /api/register { email, password }
app.post('/api/register', async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email?.trim() || !password) {
      return res.status(400).json({ message: 'email and password are required' });
    }

    const existing = await User.findOne({ email: email.toLowerCase().trim() });
    if (existing) return res.status(409).json({ message: 'Email already registered' });

    const passwordHash = await bcrypt.hash(password, 10);
    const user = await User.create({ email: email.toLowerCase().trim(), passwordHash });

    return res.status(201).json({ message: 'Registered successfully', id: user._id });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: 'Server error' });
  }
});

// Login: POST /api/login { email, password }
app.post('/api/login', async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email?.trim() || !password) {
      return res.status(400).json({ message: 'email and password are required' });
    }

    const user = await User.findOne({ email: email.toLowerCase().trim() });
    if (!user) return res.status(400).json({ message: 'User not found' });

    const ok = await bcrypt.compare(password, user.passwordHash);
    if (!ok) return res.status(400).json({ message: 'Invalid password' });

    // Save user ID in the session (this is what "logs you in")
    req.session.userId = user._id.toString();

    return res.status(200).json({ message: 'Login successful' });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: 'Server error' });
  }
});

// Me: GET /api/me (optional helper to check login)
app.get('/api/me', async (req, res) => {
  if (!req.session.userId) return res.status(401).json({ message: 'Not authenticated' });
  const user = await User.findById(req.session.userId).select('email');
  return res.json({ email: user.email });
});

// Logout: POST /api/logout
app.post('/api/logout', (req, res) => {
  req.session.destroy(() => {
    res.clearCookie('connect.sid');
    res.json({ message: 'Logged out' });
  });
});

// ---------- Form submission API (protected) ----------
// Submit: POST /api/submit { name, email, age, stream, phone, address }
app.post('/api/submit', async (req, res) => {
  try {
    if (!req.session.userId) return res.status(401).json({ message: 'Not authenticated' });

    const { name, email, age, stream, phone, address } = req.body;

    // Basic validation
    if (!name?.trim() || !email?.trim() || typeof age !== 'number' || !stream || !phone?.trim() || !address?.trim()) {
      return res.status(400).json({ message: 'All fields are required (name, email, age, stream, phone, address)' });
    }
    if (!['Commerce', 'Science', 'Arts'].includes(stream)) {
      return res.status(400).json({ message: 'stream must be Commerce, Science, or Arts' });
    }
    if (age < 0) {
      return res.status(400).json({ message: 'age must be positive' });
    }

    const doc = await Submission.create({
      user: req.session.userId,
      name: name.trim(),
      email: email.toLowerCase().trim(),
      age,
      stream,
      phone: phone.trim(),
      address: address.trim()
    });

    return res.status(201).json({ message: 'Form submitted', id: doc._id });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: 'Server error' });
  }
});

// (Optional) View my submissions: GET /api/my-submissions
app.get('/api/my-submissions', async (req, res) => {
  if (!req.session.userId) return res.status(401).json({ message: 'Not authenticated' });
  const items = await Submission.find({ user: req.session.userId }).select('-__v');
  res.json(items);
});

// ---------- Start server ----------
const PORT = 3000;
app.get('/', (req, res) => {
  res.redirect('/login.html'); // or '/register.html' if you prefer
});
app.listen(PORT, () => console.log(`🚀 Server running at http://localhost:${PORT}`));
