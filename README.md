<p align="center">
  <img src="assets/logo.png" alt="AgriSmart" width="170" />
</p>

<h3 align="center">AI crop doctor and farm assistant for Tunisian farmers</h3>

<p align="center">
  Photo diagnosis · Satellite field check · Weather-driven advice · Arabic-first, read aloud
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Expo_SDK-54-000020?logo=expo&logoColor=white" alt="Expo SDK 54" />
  <img src="https://img.shields.io/badge/React_Native-0.81-61DAFB?logo=react&logoColor=black" alt="React Native 0.81" />
  <img src="https://img.shields.io/badge/Node.js-Express-339933?logo=node.js&logoColor=white" alt="Node.js Express" />
  <img src="https://img.shields.io/badge/Python-Flask-3776AB?logo=python&logoColor=white" alt="Python Flask" />
  <img src="https://img.shields.io/badge/PostgreSQL-Neon-4169E1?logo=postgresql&logoColor=white" alt="PostgreSQL" />
  <img src="https://img.shields.io/badge/Model-MobileNetV2_·_TFLite-FF6F00?logo=tensorflow&logoColor=white" alt="MobileNetV2 TFLite" />
</p>

> 🥈 **2nd place, SmartSDG Tunisia National Hackathon** (City of Sciences, Tunis, November 2026)
> 🎓 Final-year project, Licence en Génie Logiciel et Systèmes Informatiques, ISIK Kef (defended May 2026)

---

Most plant-disease apps stop at "take a photo, get a label". AgriSmart is built around how a farmer in Tunisia actually works: often no e-mail address, weak signal in the field, Arabic first, and olive groves too big to inspect tree by tree. It combines a photo diagnosis that knows its own limits, a satellite check that shows where the farm looks weaker than usual, and daily advice computed from the local forecast — all in Arabic and French, and all readable aloud.

## Features

| Tab | What the farmer gets |
|---|---|
| **Today** | The farm's forecast turned into ranked advice: heat, frost and wind warnings, late-blight risk (Hutton criteria), olive peacock-spot risk, spray windows and a daily irrigation estimate in litres (FAO-56). Each piece of advice is labelled by how solid it is — validated model, research threshold, good practice or estimate. Phone alerts only for what needs action in the next 3 days. |
| **Diagnose** | Pick the crop, photograph a leaf. A leaf check, a crop-aware model and a second opinion from Pl@ntNet produce a result with symptoms, treatment, prevention and locally available products, exportable as PDF. No signal? The photo waits on the phone and is analysed automatically once back online. |
| **Satellite** | Sentinel-2 greenness (NDVI) and leaf water (NDMI) within 500 m of the farm, compared with the same weeks of every year since 2017 and read together with 60 days of rain. One verdict: early water stress, set-in stress, another cause, or normal. When something looks off, the app sends the farmer out to photograph the plants — and keeps what the satellite saw, what the AI suggested and what the farmer observed as separate evidence. |
| **Notebook** | One timeline of diagnoses and farm activities (irrigation, treatment, fertilizing, pruning, harvest…), plus tasks and reminders such as "re-check this tree in a week". Diagnoses sync to the farmer's account. |
| **My Farm** | Plots, crops (16 Tunisian crops, from olive and date palm to wheat and strawberry), irrigated or rain-fed, location by GPS or by choosing one of the 24 governorates. |

Also across the app:

- **Arabic-first** with full RTL layout, and French.
- **Read-aloud** across the app with a cloud neural voice (Azure's Tunisian Arabic and French voices, or ElevenLabs), falling back to the phone's own voice offline.
- **Guest mode**: photo diagnosis works without an account, because many farmers have no e-mail.
- **Farming news** from Tunisian media, refreshed every 30 minutes, with team announcements and push notifications.
- **Offline-first**: last forecast, crop guides and a real satellite example stay available without network.

## Satellite field check

<table>
  <tr>
    <td align="center"><img src="assets/satellite/demo-visual.png" width="300" alt="Sentinel-2 true colour" /><br /><sub>True colour</sub></td>
    <td align="center"><img src="assets/satellite/demo-ndvi.png" width="300" alt="Sentinel-2 NDVI" /><br /><sub>NDVI (greenness)</sub></td>
  </tr>
</table>

<sub>The example shipped in the app: an olive grove south-west of Sfax, Sentinel-2, November 2026. Greenness is about a third below its usual level for the season — the lowest of the last 10 years — while rain was near normal and leaf water was not lower, so the verdict is "another cause": go and look.</sub>

How it works, in short:

- **Imagery**: Copernicus Sentinel-2 Level-2A, read through Microsoft Planetary Computer. Statistics are computed server-side, so the backend downloads only small JSON answers, not images.
- **Zone**: a 500 m circle around the farm point (~7,850 pixels of 10 m).
- **Clouds**: cloudy scenes are skipped, and each date must have ≥ 80% clear pixels in the zone according to the scene classification layer.
- **Comparison**: the current median is compared with the same weeks in each earlier year. NDVI uses a percentage change; NDMI uses the gap in index points against year-to-year variation, because it sits near zero in Tunisian drylands.
- **Rain context**: 60 days of rain from the Open-Meteo archive (ERA5), compared with the same window in earlier years. Passes right after rain are excluded from the leaf-water reading, because wet soil inflates NDMI where trees are sparse.

The satellite only says **where** vegetation is weaker than usual — never **why**. The photo diagnosis looks for the cause.

## How the photo diagnosis works

1. **App**: the photo is resized to an 800 px JPEG (~50 KB) and sent with the crop the farmer chose.
2. **Leaf check** (OpenCV): colour masks in HSV and contour shape reject faces, hands, walls, screens and soil before the model runs.
3. **Model**: MobileNetV2 (TFLite) averages 4 views of the photo (whole and centre crop, each mirrored) and ranks only the chosen crop's classes. It refuses when less than 50% of its belief falls on that crop ("not this crop") or when the top class is below 60%.
4. **Second opinion**: with a Pl@ntNet key, Pl@ntNet leads for apple, grape, peach, pepper, potato and tomato (it measured better on field photos), with our model's answer kept alongside. For olive, our model answers first. Citrus, date palm, almond and wheat go to Pl@ntNet, matched against a Tunisian catalogue (Bayoud, red palm weevil, wheat rusts, *Tuta absoluta*…). Any failure or quota limit falls back to our model alone.
5. **Wording**: results are shown as "possible", never "confirmed", until the model passes validation on field photos.

## The model

| | |
|---|---|
| Architecture | MobileNetV2, two-phase transfer learning |
| Training data | 41,484 images, 29 classes: 26 PlantVillage classes (apple, grape, orange, peach, pepper, potato, tomato) + 3 olive classes (healthy, peacock spot, olive bud mite) |
| Validation | **95.72%** accuracy · **95.67%** weighted F1 |
| Serving | ~2.7 MB TFLite, 224×224 input, on CPU with LiteRT (`ai-edge-litert`) instead of full TensorFlow, so it fits a free-tier host |

**Measured on real photos.** Validation accuracy on lab-style images doesn't carry over to phone photos taken in a field, so the full pipeline was also tested on photos it never saw:

| End to end (leaf check + gates) | Lab photos (PlantVillage) | Field photos (PlantDoc) |
|---|---|---|
| Photos answered | 91% | 51% |
| Correct when answered | 96% | 56% |

Only 2.7% of non-leaf photos (dogs, people, vehicles) get an answer. On the same field photos Pl@ntNet was right 75% of the time it answered, which is why it leads for the crops it covers. The olive classes could not be measured: no public olive field photos exist. Full method and numbers: [`ml/EVALUATION.md`](ml/EVALUATION.md).

Next step is retraining on field photos — including photos farmers choose to share from the app (opt-in, EXIF/GPS stripped, no user id), with their right/wrong feedback.

## Architecture

```mermaid
flowchart LR
  App["Expo app<br/>React Native"] -->|REST + JWT| API["Node.js / Express API"]
  App -->|forecast| OM["Open-Meteo"]
  API --> DB[("PostgreSQL")]
  API -->|photo + crop| ML["Flask ML service<br/>OpenCV + TFLite"]
  API --> PN["Pl@ntNet API"]
  API --> S2["Sentinel-2 L2A<br/>Planetary Computer"]
  API --> RAIN["Open-Meteo archive<br/>rain history"]
  API --> TTS["Azure Speech /<br/>ElevenLabs"]
  API --> RSS["Tunisian media feeds"]
  API -->|push| PUSH["Expo push service"]
```

| Layer | Stack |
|---|---|
| Mobile | Expo SDK 54, React Native 0.81, React 19, React Navigation 7, AsyncStorage, expo-notifications, background fetch, expo-audio / expo-speech, expo-print |
| Backend | Node.js, Express, PostgreSQL (`pg`), JWT + bcrypt, express-validator, rate limiting, Nodemailer |
| ML service | Python 3.11, Flask, Gunicorn, OpenCV, Pillow, NumPy, LiteRT |
| Data & APIs | Sentinel-2 (Microsoft Planetary Computer), Open-Meteo, Pl@ntNet, Azure AI Speech / ElevenLabs, Expo push |
| Deployment | Render (API + ML service), Neon (PostgreSQL), EAS Build (Android APK) |

## Getting started

**Prerequisites:** Node.js 22, Python 3.11, and an Android phone or emulator. Expo Go is enough for most screens; push notifications and background alerts need an APK build. PostgreSQL is optional for local development.

```bash
git clone https://github.com/ahmedsalhi55/agrismart.git
cd agrismart
```

### 1. ML service

```bash
cd ml
python3.11 -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r requirements.txt
python app.py                    # http://localhost:5000
```

### 2. Backend

```bash
cd backend
npm install
cp .env.example .env             # the defaults work for local development
npm run dev:memory               # http://localhost:4000, in-memory Postgres, no database needed
```

With a real database instead:

```bash
createdb agrismart
psql -d agrismart -f sql/schema.sql
npm run dev
```

Optional keys in `backend/.env` turn on extra services; without them the app still works:

| Key | Without it |
|---|---|
| `PLANTNET_API_KEY` | Every photo uses our own model |
| `AZURE_SPEECH_KEY` or `ELEVENLABS_API_KEY` | Read-aloud uses the phone's voice |
| `SMTP_*` | Password-reset codes are printed in the server log |
| `NEWS_ADMIN_KEY` | Team announcements are off |

See [`backend/.env.example`](backend/.env.example) for the full list.

### 3. Mobile app

```bash
npm install
npx expo start
```

By default the app talks to the deployed API. To use your local backend, add your computer's LAN address to `.env` at the project root and restart Expo:

```bash
EXPO_PUBLIC_API_BASE_URL=http://192.168.1.20:4000
```

Build an installable APK with EAS:

```bash
npx eas-cli build -p android --profile preview
```

### Tests

```bash
npm test                                          # app logic: 140 tests
cd backend && npm test                            # API on in-memory Postgres: 90 tests
cd ml && python -m unittest discover -s tests     # ML service on the real model: 13 tests
```

## Project structure

```
agrismart/
├── App.js, app.config.js, eas.json     # Expo app entry and build config
├── src/
│   ├── agri/          # pure, tested logic: advice engine, satellite reading, diagnosis wording, tasks
│   ├── screens/       # Today, Diagnose, Satellite, Notebook, Farm, Result, News, onboarding…
│   ├── services/      # API clients, offline photo queue, forecast, voice, push, background tasks
│   ├── components/    # UI kit, Tunisia map, voice controls
│   ├── data/          # disease sheets, crop guides, Tunisian disease catalogue, satellite demo
│   └── i18n/          # Arabic and French strings
├── backend/
│   ├── src/routes/    # auth, ai, satellite, tts, news, push, users
│   ├── src/services/  # Sentinel-2, rain, Pl@ntNet, TTS, news feeds, push
│   ├── sql/           # schema + migrations
│   ├── scripts/       # announcements, satellite demo builder, training-photo export
│   └── test/
├── ml/
│   ├── app.py         # Flask API: leaf check, gates, prediction
│   ├── scripts/       # inference, leaf validation, evaluation, Pl@ntNet comparison
│   ├── models/        # TFLite model, class names, label map
│   ├── tests/
│   └── EVALUATION.md
├── test/              # app unit tests
└── render.yaml        # Render blueprint for the ML service
```

## API overview

| Method | Endpoint | Purpose |
|---|---|---|
| `POST` | `/api/ai/predict/ml-json` | Diagnose a photo (`{ imageBase64, crop }`). Guests allowed, 40 per hour per IP |
| `POST` | `/api/ai/predict/ml` | Same, as multipart (web) |
| `POST` / `GET` | `/api/ai/reports` | Sync and read diagnosis history (account) |
| `GET` | `/api/satellite/report?lat=&lon=` | Satellite check for a point in Tunisia |
| `POST` | `/api/tts` | Read-aloud audio for one sentence (`ar` / `fr`) |
| `GET` | `/api/news` | Farming headlines and announcements |
| `POST` | `/api/push/devices` | Register a phone for notifications |
| `POST` | `/api/auth/register`, `/login`, `/password/forgot`, `/password/reset` | Accounts |

Full reference, error codes and every environment variable: [`backend/README.md`](backend/README.md).

## Limitations and roadmap

- **Field accuracy**: retrain on field photos (PlantDoc, Tunisian olive photos, farmer-shared photos), add an "other / not a leaf" class, and calibrate confidence so "90%" means 90%.
- **Olive**: the most important Tunisian crop has the least public data; collecting labelled olive photos is the priority.
- **Cold starts**: on Render's free tier the first request after idle can take a while; the app retries and keeps photos queued meanwhile.
- **Commercial use**: Open-Meteo's free API is for non-commercial use; a commercial launch needs their paid plan.
- **Sync**: farm activities in the notebook stay on the device for now; only diagnoses sync.

## Credits

- Satellite data: contains modified Copernicus Sentinel-2 data (ESA), served by Microsoft Planetary Computer
- Weather and rain history: [Open-Meteo](https://open-meteo.com/) (CC BY 4.0)
- Disease identification: [Pl@ntNet](https://my.plantnet.org/)
- Datasets: [PlantVillage](https://github.com/spMohanty/PlantVillage-Dataset), [PlantDoc](https://github.com/pratikkayal/PlantDoc-Dataset) (evaluation), [Imagenette](https://github.com/fastai/imagenette) (non-leaf evaluation)
- Voices: Azure AI Speech, ElevenLabs
- Photographs: see [`assets/photos/CREDITS.md`](assets/photos/CREDITS.md)

## Author

**Ahmed Salhi** — software & AI engineer, founder of [Codera](https://codera.tn)

[GitHub](https://github.com/ahmedsalhi55) · [LinkedIn](https://www.linkedin.com/in/ahmed-salhi-188405298) · [Portfolio](https://portfolio-sage-mu-56.vercel.app)

## License

© 2026 Ahmed Salhi. All rights reserved. The source is public for review; contact the author for any other use.
