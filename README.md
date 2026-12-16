# SlotSync — Appointment & Time-Slot Booking App (`laravel-react-booking-slots`)

Full-stack **Appointment & Time-Slot Booking App** with **Laravel 10**, **Transactional Row-Lock Overlap Prevention**, and an **Interactive React Time-Slot Picker**.

## Key Features
- **Double-Booking Prevention**: Uses `DB::transaction()` + row locks and half-open interval overlap checks (`existing.start < new.end AND existing.end > new.start`) returning `409 Conflict` if a slot overlaps.
- **Variable Service Durations**: Supports 30m, 45m, and 60m services while locking overlapping windows accurately.
- **Reschedule & Cancel**: Customers or Admins can reschedule confirmed bookings into newly validated slots or cancel bookings to free slots immediately.

## Installation

```bash
cd backend
cp .env.example .env
composer install
php artisan key:generate
touch database/database.sqlite
php artisan migrate:fresh --seed
php artisan serve --port=8007
```

```bash
cd ../frontend
npm install
npm run dev
```

Run automated feature tests:
```bash
cd backend
php artisan test
```

## Demo Accounts
- **Client:** `customer@slotsync.dev` / `password123`
- **Admin:** `admin@slotsync.dev` / `password123`

## Author
**Deepak Giri** — [GitHub](https://github.com/girid3220-ship-it) | [LinkedIn](https://www.linkedin.com/in/deepak-giri01/)
