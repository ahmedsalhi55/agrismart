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

New database — `schema.sql` is the full current schema:
```
psql -U postgres -d agrismart -f sql/schema.sql
```

Existing database — apply any migrations you haven't run, in order. All are
idempotent and non-destructive, so re-running one is safe:
```
psql -U postgres -d agrismart -f sql/migrations/003_report_sync.sql
psql -U postgres -d agrismart -f sql/migrations/004_training_photos.sql
```

4) Run
```
npm run dev
```

5) Test — runs against an in-memory Postgres (pg-mem); no database needed
```
npm test
```

## API

### Auth
- `POST /api/auth/register` — Create a new farmer account
- `POST /api/auth/login` — Login and receive JWT
- `POST /api/auth/password/forgot` — Request password reset email
- `POST /api/auth/password/reset` — Reset password with emailed code

### AI / Diagnosis
- `POST /api/ai/predict/ml-json` — ML prediction from `{ imageBase64, crop? }` (token optional; native app)
- `POST /api/ai/predict/ml` — ML prediction from multipart `image`, `crop?` (token optional; web app)

  Photo analysis is open to guests: many farmers have no e-mail. A missing, bad or expired
  token continues as a guest; guests are capped per IP per hour (`GUEST_AI_RATE_LIMIT_MAX`,
  default 40) and get `429 { error: 'guest_limit' }` over it. Signed-in users are not
  counted. Backup (`/api/ai/reports`) still needs an account.

  With `PLANTNET_API_KEY`, for apple, grape, peach, pepper, potato and tomato: our ML
  service runs first (its leaf check: "not a leaf" stays `400 not_leaf` and costs no
  Pl@ntNet request), then Pl@ntNet. Its best answer among that crop's diseases with
  score ≥ 0.10 is returned as the result (`result.source: 'plantnet'`, our model's
  answer in `model_top` and `checks.second_opinion`); otherwise `400 {valid:false,
  reason:'unsure'}` (or our `not_this_crop` when Pl@ntNet found nothing for the crop).
  No key, over the daily cap, quota (429), errors or time-out (12 s): our model alone.
  `GET /api/ai/ml/health` shows `plantnet` (configured, crops, limit, used today; never
  the key). Measured on field photos in `ml/EVALUATION.md`.

  Since 2026-11-18 every crop goes to Pl@ntNet: our model's diseases plus a Tunisian
  catalog (`src/data/diseaseCatalog.js`: olive pests, Bayoud, red palm weevil, wheat
  rusts, *Tuta absoluta*, grape mildews …) as `PN:<id>`, and anything else at score
  ≥ 0.30 as `PN:other:<code>`. Olive: our model first, Pl@ntNet only if it refuses.
  Citrus, date palm, almond, wheat: Pl@ntNet only (`400 unsupported_crop` without a
  key, `503` if it fails). `checks.verification` says whether our model agreed.

- `PUT /api/ai/training-photos/:id` — `{ token, feedback }` (no account: the token from
  the predict response proves ownership)
- `DELETE /api/ai/training-photos/:id` — `{ token }` (consent withdrawn)

  With `share: true` on a predict request (the farmer agreed in the app), the photo —
  EXIF/GPS stripped, no user id — and the outcome are stored in `training_photos`; the
  response carries `training: { id, token }`. Export for retraining:
  `node scripts/export-training-photos.js <out-dir> [--only-confirmed]`.
- `GET /api/ai/ml/health` — Check ML service status
- `POST /api/ai/reports` — Sync device diagnoses, `{ reports: [...] }`, 1–50 per call (auth).
  Idempotent on `clientId`: re-sending a report updates it (e.g. farmer feedback).
- `GET /api/ai/reports?limit=100` — Diagnosis history, newest first (auth; max 500)

Predict responses: `200 {result, checks}` on success, `400 {valid:false, message}`
when the photo is rejected (not a leaf / too uncertain), `413 IMAGE_TOO_LARGE` over
9 MB, `503` when the ML service is down. 400 is about the photo, 503 is about
infrastructure — the app relies on that distinction.

`POST /api/ai/predict` was removed: no client called it, and its insert violated
`plant_reports.image_url NOT NULL`, so it could never succeed.

### Read-aloud (text-to-speech)
- `POST /api/tts` `{ lang: "ar" | "fr", text }` → `{ id, url }` — synthesises one sentence
  (≤ 400 chars) with the configured provider: **ElevenLabs** (free plan, no card;
  model `eleven_flash_v2_5`) or **Azure** (Tunisian Arabic `ar-TN-ReemNeural`, French
  `fr-FR-DeniseNeural`). No user account needed. Text goes in the body, never the URL.
- `GET /api/tts/:id.mp3` — the audio, cached in memory and shared by every farmer
  (immutable, so phones and proxies cache it too).
- `GET /api/tts/info` — which provider, model and voice ids the server is using, and
  today's character use. No keys. Open it in a browser after deploying to check setup.
- Errors are codes only: `400 invalid_tts_request`, `503 tts_unavailable | tts_budget`
  (not configured / free quota used — the app then uses the phone's voice),
  `502 tts_failed`. Rate limit `TTS_RATE_LIMIT_MAX` (default 160/min per IP).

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
| `GUEST_AI_RATE_LIMIT_MAX` | No | Photo analyses per IP per hour without an account (default 40) |
| `PLANTNET_API_KEY` | No | Pl@ntNet key (free: 500 requests/day). With it, apple/grape/peach/pepper/potato/tomato photos are diagnosed by Pl@ntNet; olive and everything else by our model |
| `PLANTNET_DAILY_LIMIT` / `PLANTNET_MIN_SCORE` | No | Our daily cap (default 450) and the score needed to answer (default 0.10) |
| `TRAINING_PHOTOS_MAX` | No | Shared photos kept at most (default 20000 ≈ 1 GB) |
| `TTS_PROVIDER` | No | `elevenlabs` or `azure`; default: whichever key is set (Azure first) |
| `ELEVENLABS_API_KEY` | No | ElevenLabs key (free plan: email sign-up, no card, ~10 k credits/month; audio must credit ElevenLabs — the app's sources text does) |
| `ELEVENLABS_VOICE_AR` / `ELEVENLABS_VOICE_FR` | No | Voice ids from the ElevenLabs Voice Library; default: the multilingual premade voice "Sarah" for both |
| `AZURE_SPEECH_KEY` / `AZURE_SPEECH_REGION` | No | Azure AI Speech (free F0 0.5 M chars/month; card or Azure for Students) |
| `AZURE_TTS_VOICE_AR` / `AZURE_TTS_VOICE_FR` | No | Override voices (defaults `ar-TN-ReemNeural`, `fr-FR-DeniseNeural`) |
| `TTS_DAILY_CHAR_BUDGET` | No | Characters synthesised per day before the app falls back to the phone voice (default 300 for ElevenLabs, 15000 for Azure) |
