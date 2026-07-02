# Task 05 — Hotel Booking Platform Backend API

A complete **Hotel Booking Backend API** with room listings, availability search, booking management, and JWT-secured role-based access control.

## Features
- Room listings — owners can create, edit, delete their rooms
- Search & filter rooms by check-in/check-out dates, price, type, location, guest count
- Room booking with availability conflict detection
- Automatic total price calculation (nights × price/night)
- JWT authentication (register, login, protected routes)
- Role-Based Access Control: `user`, `owner`, `admin`
- Owners can manage their own rooms and view bookings made on them
- Admin statistics dashboard
- Input validation and proper error handling on all endpoints
- Security: Helmet, CORS, Morgan logging

## Project Structure

```
task05-hotel-booking-platform/
├── server.js          # Main application (all routes)
├── data/
│   └── hotel.json     # Auto-created DB (users + rooms + bookings)
├── package.json
├── .env
├── .env.example
├── .gitignore
└── README.md
```

## Setup

```bash
npm install
cp .env.example .env
# Set a strong JWT_SECRET in .env
npm start
# Server runs on http://localhost:3005
```

## Roles & Permissions

| Role | What they can do |
|------|-----------------|
| `user` | Register, login, search rooms, make/cancel own bookings |
| `owner` | Everything user can + create/edit/delete own rooms, view bookings on own rooms |
| `admin` | Full access — all users, all rooms, all bookings, stats |

## API Reference

### Authentication

| Method | Route | Auth | Description |
|--------|-------|------|-------------|
| POST | `/auth/register` | ❌ | Register (include `role`: user/owner/admin) |
| POST | `/auth/login` | ❌ | Login, get JWT token |
| GET | `/auth/profile` | ✅ | Get logged-in user's profile |

### Rooms

| Method | Route | Auth | Description |
|--------|-------|------|-------------|
| GET | `/rooms` | ❌ | List/search rooms with filters |
| GET | `/rooms/:id` | ❌ | Room details + upcoming bookings |
| POST | `/rooms` | ✅ Owner/Admin | Create room listing |
| PUT | `/rooms/:id` | ✅ Owner/Admin | Update room (owners: own rooms only) |
| DELETE | `/rooms/:id` | ✅ Owner/Admin | Soft-delete room |

**Search Query Parameters for `GET /rooms`:**
```
checkIn       YYYY-MM-DD   Filter by availability
checkOut      YYYY-MM-DD   Filter by availability
type          string       single | double | suite | deluxe | penthouse
minPrice      number       Minimum price per night
maxPrice      number       Maximum price per night
maxGuests     integer      Minimum guest capacity needed
location      string       Partial match on location name
```

### Bookings

| Method | Route | Auth | Description |
|--------|-------|------|-------------|
| GET | `/bookings` | ✅ | My bookings (admin: all bookings) |
| GET | `/bookings/:id` | ✅ | Booking details |
| POST | `/bookings` | ✅ User/Admin | Reserve a room |
| DELETE | `/bookings/:id` | ✅ | Cancel booking (future only) |

### Owner Dashboard

| Method | Route | Auth | Description |
|--------|-------|------|-------------|
| GET | `/owner/rooms` | ✅ Owner/Admin | My room listings |
| GET | `/owner/bookings` | ✅ Owner/Admin | Bookings on my rooms |

### Admin

| Method | Route | Auth | Description |
|--------|-------|------|-------------|
| GET | `/admin/users` | ✅ Admin | All registered users |
| GET | `/admin/stats` | ✅ Admin | Platform stats (users, rooms, revenue) |

### Health

| Method | Route | Description |
|--------|-------|-------------|
| GET | `/health` | API health check |

---

## Example: Full Booking Flow

### Step 1 — Register as Owner
```bash
curl -X POST http://localhost:3005/auth/register \
  -H "Content-Type: application/json" \
  -d '{"name":"Hotel Owner","email":"owner@hotel.com","password":"pass123","role":"owner"}'
```

### Step 2 — Create a Room (Owner token required)
```bash
curl -X POST http://localhost:3005/rooms \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <owner_token>" \
  -d '{
    "title": "Deluxe Sea View Suite",
    "description": "Stunning sea view from a luxury 5-star suite with all modern amenities included",
    "type": "suite",
    "pricePerNight": 150,
    "maxGuests": 2,
    "location": "Mumbai, Maharashtra",
    "amenities": ["WiFi", "AC", "Pool", "Breakfast", "Parking"]
  }'
```

### Step 3 — Register as User & Login
```bash
curl -X POST http://localhost:3005/auth/register \
  -H "Content-Type: application/json" \
  -d '{"name":"Guest User","email":"guest@test.com","password":"pass123","role":"user"}'
```

### Step 4 — Search Available Rooms
```bash
curl "http://localhost:3005/rooms?checkIn=2025-09-01&checkOut=2025-09-05&type=suite&maxGuests=2"
```

### Step 5 — Book a Room (User token required)
```bash
curl -X POST http://localhost:3005/bookings \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <user_token>" \
  -d '{
    "roomId": "<room_id_from_search>",
    "checkIn": "2025-09-01",
    "checkOut": "2025-09-05",
    "guests": 2,
    "specialRequests": "Late check-in please"
  }'
```

**Booking Response:**
```json
{
  "success": true,
  "message": "Booking confirmed!",
  "data": {
    "id": "uuid",
    "roomTitle": "Deluxe Sea View Suite",
    "checkIn": "2025-09-01",
    "checkOut": "2025-09-05",
    "nights": 4,
    "guests": 2,
    "pricePerNight": 150,
    "totalPrice": 600,
    "status": "confirmed"
  }
}
```

### Step 6 — Cancel Booking
```bash
curl -X DELETE http://localhost:3005/bookings/<booking_id> \
  -H "Authorization: Bearer <user_token>"
```

### Step 7 — Admin Stats
```bash
curl http://localhost:3005/admin/stats \
  -H "Authorization: Bearer <admin_token>"
```
```json
{
  "data": {
    "totalUsers": 10,
    "totalRooms": 5,
    "totalBookings": 23,
    "confirmedBookings": 18,
    "totalRevenue": 12450
  }
}
```

---

## Room Types
`single` | `double` | `suite` | `deluxe` | `penthouse`

## Booking Rules
- Check-in date must be today or future
- Check-out must be after check-in
- Guest count cannot exceed room's `maxGuests`
- Cannot double-book a room (overlap detection)
- Cannot cancel a booking after check-in date

## Tech Stack
- Node.js + Express.js
- JWT (jsonwebtoken) — authentication
- bcryptjs — password hashing
- LowDB — JSON file database (swap with PostgreSQL/MySQL in production)
- Helmet — security headers
- CORS — cross-origin resource sharing
- Morgan — HTTP request logging
- dotenv — environment config


