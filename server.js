/**
 * Task 05 - Hotel Booking Platform - Backend API (Mini Project)
 * Full-featured hotel booking system with:
 * - Room listings (create, edit, delete by owners)
 * - Search & filter rooms by check-in/check-out, price, type
 * - Room booking (reserve available rooms)
 * - JWT Authentication (admin, user, owner roles)
 * - Input validation & error handling
 * - Relational data: rooms, users, bookings
 */

require('dotenv').config();
const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { v4: uuidv4 } = require('uuid');
const low = require('lowdb');
const FileSync = require('lowdb/adapters/FileSync');
const path = require('path');
const fs = require('fs');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');

const app = express();

// ─── Middleware ─────────────────────────────────────────────────────
app.use(helmet());
app.use(cors());
app.use(morgan('dev'));
app.use(express.json());

// ─── Config ─────────────────────────────────────────────────────────
const JWT_SECRET = process.env.JWT_SECRET || 'hotel_booking_jwt_secret_prodigy_2025';
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '24h';
const SALT_ROUNDS = 12;

// ─── Database ───────────────────────────────────────────────────────
const dbDir = path.join(__dirname, 'data');
if (!fs.existsSync(dbDir)) fs.mkdirSync(dbDir, { recursive: true });

const db = low(new FileSync(path.join(dbDir, 'hotel.json')));
db.defaults({ users: [], rooms: [], bookings: [] }).write();

console.log('✓ Hotel Booking Database ready');

// ─── Auth Middleware ─────────────────────────────────────────────────
function authenticate(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) {
    return res.status(401).json({ success: false, message: 'Authorization token required' });
  }
  try {
    req.user = jwt.verify(authHeader.split(' ')[1], JWT_SECRET);
    next();
  } catch (err) {
    res.status(401).json({ success: false, message: 'Invalid or expired token' });
  }
}

function authorize(...roles) {
  return (req, res, next) => {
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ success: false, message: `Requires role: ${roles.join(' or ')}` });
    }
    next();
  };
}

// ─── Validation Helpers ──────────────────────────────────────────────
const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validateDateRange(checkIn, checkOut) {
  const errors = [];
  const today = new Date(); today.setHours(0,0,0,0);
  const inDate = new Date(checkIn);
  const outDate = new Date(checkOut);

  if (isNaN(inDate)) errors.push('checkIn must be a valid date (YYYY-MM-DD)');
  if (isNaN(outDate)) errors.push('checkOut must be a valid date (YYYY-MM-DD)');
  if (!errors.length) {
    if (inDate < today) errors.push('checkIn cannot be in the past');
    if (outDate <= inDate) errors.push('checkOut must be after checkIn');
  }
  return errors;
}

function getNights(checkIn, checkOut) {
  const diff = new Date(checkOut) - new Date(checkIn);
  return Math.ceil(diff / (1000 * 60 * 60 * 24));
}

// Check if room is available for the given dates
function isRoomAvailable(roomId, checkIn, checkOut, excludeBookingId = null) {
  const bookings = db.get('bookings').filter({ roomId, status: 'confirmed' }).value();
  const reqIn = new Date(checkIn);
  const reqOut = new Date(checkOut);

  return !bookings.some((b) => {
    if (b.id === excludeBookingId) return false;
    const bIn = new Date(b.checkIn);
    const bOut = new Date(b.checkOut);
    return reqIn < bOut && reqOut > bIn; // Overlap check
  });
}

// ─── AUTH ROUTES ─────────────────────────────────────────────────────

// POST /auth/register
app.post('/auth/register', async (req, res) => {
  try {
    const { name, email, password, role } = req.body;
    const validRoles = ['user', 'owner', 'admin'];
    const errors = [];

    if (!name || name.trim().length < 2) errors.push('name must be at least 2 characters');
    if (!email || !emailRegex.test(email)) errors.push('valid email is required');
    if (!password || password.length < 6) errors.push('password must be at least 6 characters');
    if (role && !validRoles.includes(role)) errors.push(`role must be: ${validRoles.join(', ')}`);

    if (errors.length) return res.status(400).json({ success: false, errors });

    const exists = db.get('users').find((u) => u.email.toLowerCase() === email.toLowerCase()).value();
    if (exists) return res.status(400).json({ success: false, message: 'Email already registered' });

    const hashedPassword = await bcrypt.hash(password, SALT_ROUNDS);
    const user = {
      id: uuidv4(),
      name: name.trim(),
      email: email.toLowerCase().trim(),
      password: hashedPassword,
      role: role || 'user',
      createdAt: new Date().toISOString(),
    };
    db.get('users').push(user).write();

    const token = jwt.sign({ id: user.id, name: user.name, email: user.email, role: user.role }, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });
    const { password: _, ...safeUser } = user;

    res.status(201).json({ success: true, message: 'Registration successful', data: { user: safeUser, token } });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// POST /auth/login
app.post('/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) return res.status(400).json({ success: false, message: 'Email and password required' });

    const user = db.get('users').find((u) => u.email.toLowerCase() === email.toLowerCase()).value();
    if (!user || !(await bcrypt.compare(password, user.password))) {
      return res.status(401).json({ success: false, message: 'Invalid email or password' });
    }

    const token = jwt.sign({ id: user.id, name: user.name, email: user.email, role: user.role }, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });
    const { password: _, ...safeUser } = user;

    res.json({ success: true, message: 'Login successful', data: { user: safeUser, token } });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// GET /auth/profile
app.get('/auth/profile', authenticate, (req, res) => {
  const user = db.get('users').find({ id: req.user.id }).value();
  if (!user) return res.status(404).json({ success: false, message: 'User not found' });
  const { password, ...safeUser } = user;
  res.json({ success: true, data: safeUser });
});

// ─── ROOM ROUTES ─────────────────────────────────────────────────────

// GET /rooms - Search & filter rooms
app.get('/rooms', (req, res) => {
  const { checkIn, checkOut, minPrice, maxPrice, type, maxGuests, location } = req.query;

  let rooms = db.get('rooms').filter({ isActive: true }).value();

  // Filter by availability
  if (checkIn && checkOut) {
    const dateErrors = validateDateRange(checkIn, checkOut);
    if (dateErrors.length) return res.status(400).json({ success: false, errors: dateErrors });
    rooms = rooms.filter((r) => isRoomAvailable(r.id, checkIn, checkOut));
  }

  // Filter by price range
  if (minPrice) rooms = rooms.filter((r) => r.pricePerNight >= parseFloat(minPrice));
  if (maxPrice) rooms = rooms.filter((r) => r.pricePerNight <= parseFloat(maxPrice));

  // Filter by room type
  if (type) rooms = rooms.filter((r) => r.type.toLowerCase() === type.toLowerCase());

  // Filter by max guests
  if (maxGuests) rooms = rooms.filter((r) => r.maxGuests >= parseInt(maxGuests));

  // Filter by location
  if (location) rooms = rooms.filter((r) => r.location.toLowerCase().includes(location.toLowerCase()));

  res.json({
    success: true,
    count: rooms.length,
    filters: { checkIn, checkOut, minPrice, maxPrice, type, maxGuests, location },
    data: rooms,
  });
});

// GET /rooms/:id - Get single room
app.get('/rooms/:id', (req, res) => {
  const room = db.get('rooms').find({ id: req.params.id }).value();
  if (!room) return res.status(404).json({ success: false, message: 'Room not found' });

  // Get current and upcoming bookings for this room
  const bookings = db.get('bookings').filter({ roomId: room.id, status: 'confirmed' }).value()
    .map(({ userId, ...b }) => b); // Hide userId

  res.json({ success: true, data: { ...room, upcomingBookings: bookings } });
});

// POST /rooms - Create room (owner/admin only)
app.post('/rooms', authenticate, authorize('owner', 'admin'), (req, res) => {
  const { title, description, type, pricePerNight, maxGuests, location, amenities, images } = req.body;
  const errors = [];

  if (!title || title.trim().length < 3) errors.push('title must be at least 3 characters');
  if (!description || description.trim().length < 10) errors.push('description must be at least 10 characters');
  if (!type || !['single', 'double', 'suite', 'deluxe', 'penthouse'].includes(type)) {
    errors.push('type must be: single, double, suite, deluxe, or penthouse');
  }
  if (!pricePerNight || isNaN(pricePerNight) || pricePerNight <= 0) errors.push('pricePerNight must be a positive number');
  if (!maxGuests || !Number.isInteger(maxGuests) || maxGuests < 1) errors.push('maxGuests must be a positive integer');
  if (!location || location.trim().length < 2) errors.push('location is required');

  if (errors.length) return res.status(400).json({ success: false, errors });

  const room = {
    id: uuidv4(),
    ownerId: req.user.id,
    ownerName: req.user.name,
    title: title.trim(),
    description: description.trim(),
    type,
    pricePerNight: parseFloat(pricePerNight),
    maxGuests,
    location: location.trim(),
    amenities: amenities || [],
    images: images || [],
    isActive: true,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  db.get('rooms').push(room).write();
  res.status(201).json({ success: true, message: 'Room created successfully', data: room });
});

// PUT /rooms/:id - Update room (owner of room or admin)
app.put('/rooms/:id', authenticate, authorize('owner', 'admin'), (req, res) => {
  const room = db.get('rooms').find({ id: req.params.id }).value();
  if (!room) return res.status(404).json({ success: false, message: 'Room not found' });

  // Owners can only edit their own rooms
  if (req.user.role === 'owner' && room.ownerId !== req.user.id) {
    return res.status(403).json({ success: false, message: 'You can only edit your own rooms' });
  }

  const allowedFields = ['title', 'description', 'type', 'pricePerNight', 'maxGuests', 'location', 'amenities', 'images', 'isActive'];
  const updates = {};
  for (const field of allowedFields) {
    if (req.body[field] !== undefined) updates[field] = req.body[field];
  }

  const validTypes = ['single', 'double', 'suite', 'deluxe', 'penthouse'];
  if (updates.type && !validTypes.includes(updates.type)) {
    return res.status(400).json({ success: false, message: `type must be: ${validTypes.join(', ')}` });
  }
  if (updates.pricePerNight && (isNaN(updates.pricePerNight) || updates.pricePerNight <= 0)) {
    return res.status(400).json({ success: false, message: 'pricePerNight must be positive' });
  }

  updates.updatedAt = new Date().toISOString();
  db.get('rooms').find({ id: req.params.id }).assign(updates).write();
  const updated = db.get('rooms').find({ id: req.params.id }).value();

  res.json({ success: true, message: 'Room updated', data: updated });
});

// DELETE /rooms/:id - Delete room (owner or admin)
app.delete('/rooms/:id', authenticate, authorize('owner', 'admin'), (req, res) => {
  const room = db.get('rooms').find({ id: req.params.id }).value();
  if (!room) return res.status(404).json({ success: false, message: 'Room not found' });

  if (req.user.role === 'owner' && room.ownerId !== req.user.id) {
    return res.status(403).json({ success: false, message: 'You can only delete your own rooms' });
  }

  // Check for upcoming confirmed bookings
  const today = new Date().toISOString().split('T')[0];
  const activeBookings = db.get('bookings').filter({ roomId: req.params.id, status: 'confirmed' })
    .filter((b) => b.checkOut > today).value();

  if (activeBookings.length > 0) {
    return res.status(400).json({
      success: false,
      message: `Cannot delete room with ${activeBookings.length} active booking(s)`,
    });
  }

  // Soft delete (mark inactive)
  db.get('rooms').find({ id: req.params.id }).assign({ isActive: false, updatedAt: new Date().toISOString() }).write();
  res.json({ success: true, message: 'Room deleted (deactivated) successfully' });
});

// ─── BOOKING ROUTES ───────────────────────────────────────────────────

// GET /bookings - Get user's bookings (admin sees all)
app.get('/bookings', authenticate, (req, res) => {
  let bookings;
  if (req.user.role === 'admin') {
    bookings = db.get('bookings').value();
  } else {
    bookings = db.get('bookings').filter({ userId: req.user.id }).value();
  }

  // Enrich with room details
  const enriched = bookings.map((b) => {
    const room = db.get('rooms').find({ id: b.roomId }).value();
    return { ...b, room: room ? { id: room.id, title: room.title, location: room.location, type: room.type } : null };
  });

  res.json({ success: true, count: enriched.length, data: enriched });
});

// GET /bookings/:id
app.get('/bookings/:id', authenticate, (req, res) => {
  const booking = db.get('bookings').find({ id: req.params.id }).value();
  if (!booking) return res.status(404).json({ success: false, message: 'Booking not found' });

  if (req.user.role !== 'admin' && booking.userId !== req.user.id) {
    return res.status(403).json({ success: false, message: 'Access denied' });
  }

  const room = db.get('rooms').find({ id: booking.roomId }).value();
  res.json({ success: true, data: { ...booking, room } });
});

// POST /bookings - Create booking (authenticated users)
app.post('/bookings', authenticate, authorize('user', 'admin'), (req, res) => {
  const { roomId, checkIn, checkOut, guests, specialRequests } = req.body;
  const errors = [];

  if (!roomId) errors.push('roomId is required');
  if (!checkIn || !checkOut) errors.push('checkIn and checkOut are required');
  else errors.push(...validateDateRange(checkIn, checkOut));
  if (!guests || !Number.isInteger(guests) || guests < 1) errors.push('guests must be a positive integer');

  if (errors.length) return res.status(400).json({ success: false, errors });

  const room = db.get('rooms').find({ id: roomId, isActive: true }).value();
  if (!room) return res.status(404).json({ success: false, message: 'Room not found or unavailable' });

  if (guests > room.maxGuests) {
    return res.status(400).json({ success: false, message: `Room max capacity: ${room.maxGuests} guests` });
  }

  if (!isRoomAvailable(roomId, checkIn, checkOut)) {
    return res.status(409).json({ success: false, message: 'Room is not available for selected dates' });
  }

  const nights = getNights(checkIn, checkOut);
  const totalPrice = parseFloat((nights * room.pricePerNight).toFixed(2));

  const booking = {
    id: uuidv4(),
    userId: req.user.id,
    userName: req.user.name,
    roomId,
    roomTitle: room.title,
    checkIn,
    checkOut,
    nights,
    guests,
    pricePerNight: room.pricePerNight,
    totalPrice,
    specialRequests: specialRequests || '',
    status: 'confirmed',
    createdAt: new Date().toISOString(),
  };

  db.get('bookings').push(booking).write();
  res.status(201).json({
    success: true,
    message: 'Booking confirmed!',
    data: booking,
  });
});

// DELETE /bookings/:id - Cancel booking
app.delete('/bookings/:id', authenticate, (req, res) => {
  const booking = db.get('bookings').find({ id: req.params.id }).value();
  if (!booking) return res.status(404).json({ success: false, message: 'Booking not found' });

  if (req.user.role !== 'admin' && booking.userId !== req.user.id) {
    return res.status(403).json({ success: false, message: 'Access denied' });
  }

  if (booking.status === 'cancelled') {
    return res.status(400).json({ success: false, message: 'Booking is already cancelled' });
  }

  // Allow cancellation only if check-in is in the future
  if (new Date(booking.checkIn) <= new Date()) {
    return res.status(400).json({ success: false, message: 'Cannot cancel booking after check-in date' });
  }

  db.get('bookings').find({ id: req.params.id }).assign({ status: 'cancelled', cancelledAt: new Date().toISOString() }).write();
  res.json({ success: true, message: 'Booking cancelled successfully' });
});

// ─── OWNER ROUTES ─────────────────────────────────────────────────────

// GET /owner/rooms - Owner sees their own rooms
app.get('/owner/rooms', authenticate, authorize('owner', 'admin'), (req, res) => {
  const rooms = req.user.role === 'admin'
    ? db.get('rooms').value()
    : db.get('rooms').filter({ ownerId: req.user.id }).value();

  res.json({ success: true, count: rooms.length, data: rooms });
});

// GET /owner/bookings - Bookings for owner's rooms
app.get('/owner/bookings', authenticate, authorize('owner', 'admin'), (req, res) => {
  const ownerRooms = db.get('rooms').filter({ ownerId: req.user.id }).map('id').value();
  const bookings = req.user.role === 'admin'
    ? db.get('bookings').value()
    : db.get('bookings').filter((b) => ownerRooms.includes(b.roomId)).value();

  res.json({ success: true, count: bookings.length, data: bookings });
});

// ─── ADMIN ROUTES ─────────────────────────────────────────────────────

app.get('/admin/users', authenticate, authorize('admin'), (req, res) => {
  const users = db.get('users').map(({ password, ...u }) => u).value();
  res.json({ success: true, count: users.length, data: users });
});

app.get('/admin/stats', authenticate, authorize('admin'), (req, res) => {
  const totalUsers = db.get('users').size().value();
  const totalRooms = db.get('rooms').filter({ isActive: true }).size().value();
  const totalBookings = db.get('bookings').size().value();
  const confirmedBookings = db.get('bookings').filter({ status: 'confirmed' }).size().value();
  const totalRevenue = db.get('bookings').filter({ status: 'confirmed' }).sumBy('totalPrice').value();

  res.json({
    success: true,
    data: { totalUsers, totalRooms, totalBookings, confirmedBookings, totalRevenue },
  });
});

// ─── HEALTH CHECK ─────────────────────────────────────────────────────
app.get('/health', (req, res) => {
  res.json({ success: true, status: 'Hotel Booking API is running', timestamp: new Date().toISOString() });
});

// 404 + Error handlers
app.use((req, res) => res.status(404).json({ success: false, message: `${req.method} ${req.path} not found` }));
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ success: false, message: 'Internal server error' });
});

const PORT = process.env.PORT || 3005;
app.listen(PORT, () => {
  console.log(`\n🏨 Task 05 - Hotel Booking Platform API`);
  console.log(`🚀 Running on http://localhost:${PORT}`);
  console.log('\nEndpoints:');
  console.log('  Auth:     POST /auth/register | POST /auth/login | GET /auth/profile');
  console.log('  Rooms:    GET /rooms | POST /rooms | PUT /rooms/:id | DELETE /rooms/:id');
  console.log('  Bookings: GET /bookings | POST /bookings | DELETE /bookings/:id');
  console.log('  Owner:    GET /owner/rooms | GET /owner/bookings');
  console.log('  Admin:    GET /admin/users | GET /admin/stats\n');
});

module.exports = app;
