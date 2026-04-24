# AgriSmart Backend

## Features
- PostgreSQL for users, roles, plant reports
- JWT authentication with bcrypt password hashing
- Password reset via email (SMTP / Nodemailer)
- Plant image analysis via custom-trained ML model (MobileNetV2)
- Rate limiting on auth and AI endpoints

## Setup

1) Install dependencies
```
cd backend
npm install
```

2) Create `.env` from `.env.example`

3) PostgreSQL schema
```
psql -U postgres -d agrismart -f sql/schema.sql
```

4) Run
```
npm run dev
```

## API

### Auth
- `POST /api/auth/register` — Create a new farmer account
- `POST /api/auth/login` — Login and receive JWT
- `POST /api/auth/password/forgot` — Request password reset email
- `POST /api/auth/password/reset` — Reset password with emailed code

### AI / Diagnosis
- `POST /api/ai/predict` — Upload plant image for ML diagnosis (auth required, saves to DB)
- `POST /api/ai/predict/ml` — ML prediction (auth required)
- `GET /api/ai/ml/health` — Check ML service status
- `GET /api/ai/reports` — List user's diagnosis history (auth required)

### Health
- `GET /health` — Server health check

## Environment Variables

| Variable | Required | Description |
|----------|----------|-------------|
| `PORT` | Yes | Server port (default: 4000) |
| `APP_BASE_URL` | Yes | Public URL for uploaded image links |
| `PGHOST` | Yes | PostgreSQL host |
| `PGPORT` | Yes | PostgreSQL port |
| `PGUSER` | Yes | PostgreSQL user |
| `PGPASSWORD` | Yes | PostgreSQL password |
| `PGDATABASE` | Yes | PostgreSQL database name |
| `JWT_SECRET` | Yes | Secret for signing JWT tokens |
| `JWT_EXPIRES_IN` | No | Token expiry (default: 7d) |
| `SMTP_HOST` | No | SMTP server for password reset emails |
| `SMTP_PORT` | No | SMTP port |
| `SMTP_USER` | No | SMTP username |
| `SMTP_PASS` | No | SMTP password |
| `SMTP_FROM` | No | Email sender address |
| `ML_SERVICE_URL` | No | URL of the Python ML service (default: http://localhost:5000) |
