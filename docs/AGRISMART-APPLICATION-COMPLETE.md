# AgriSmart v1.0 — Documentation complète de l’application

Document généré à partir de l’état actuel du dépôt. Il décrit l’app mobile, le backend, le service ML, les données, la configuration et les limites importantes.

---

## 1. Vue d’ensemble

**AgriSmart** est une application **React Native (Expo)** pour agriculteurs, centrée sur :

- l’**authentification** (inscription, connexion, réinitialisation de mot de passe) via une **API Node.js (Express)** et **PostgreSQL** ;
- le **diagnostic** d’une image de feuille via un **modèle d’apprentissage profond** (CNN **MobileNetV2** exporté en **TensorFlow Lite**), servi par un **petit service Python (Flask)** et appelé par le backend ou indirectement par l’app ;
- l’**historique** des diagnostics (stockage **local** sur l’appareil) ;
- des **guides** cultures (contenu intégré, multilingue) ;
- l’interface en **arabe** et **français** (Bidi / RTL géré côté écrans).

**Ce que le projet n’implémente pas dans le code actuel** (ou pas end-to-end) :

- pas de **KNN** / **SVM** dans le pipeline de production (classification par réseau profond seulement) ;
- pas de **détection d’objets** (boîtes autour des lésions) — c’est de la **classification d’image** (une ou plusieurs classes en sortie) ;
- l’endpoint backend **`GET /api/ai/reports`** existe, mais l’**app mobile ne synchronise pas** l’historique avec le serveur (historique = AsyncStorage uniquement) ;
- l’enregistrement côté serveur pour **`POST /api/ai/predict`** insère `image_url: null` alors que le schéma SQL initial impose `image_url NOT NULL` — à aligner (migration ou placeholder URL) en production (voir section 6).

---

## 2. Structure du dépôt

| Zone | Rôle |
|------|------|
| Racine (`App.js`, `index.js`, `app.json`, `package.json`, `eas.json`) | Application Expo, config build EAS, point d’entrée |
| `src/` | UI, navigation, services, thème, i18n, données locales |
| `backend/` | API REST Express, auth JWT, rate limiting, proxy vers ML |
| `ml/` | API Flask, script d’inférence TFLite (`predict.py`), dossier `models/` |
| `docs/` | Schémas, Gantt, CSV, cette documentation |
| `assets/` | Icônes, splash, favicon |

---

## 3. Application mobile (Expo / React Native)

### 3.1 Stack technique

- **Expo** ~54, **React** 19, **React Native** 0.81  
- **Navigation** : `@react-navigation/native` (Stack + onglets bas)  
- **HTTP** : `axios`  
- **Stockage** : `@react-native-async-storage/async-storage`  
- **Média** : `expo-image-picker`, `expo-image-manipulator`  
- **Gestion d’erreurs** : ErrorBoundary dans `App.js` (classe)

### 3.2 Point d’entrée et enveloppe

- `App.js` enveloppe l’app avec : `GestureHandlerRootView` → `SafeAreaProvider` → `ErrorBoundary` → `AppProvider` → `RootNavigator`, `StatusBar` en thème clair `dark` sur fond clair.

### 3.3 Configuration API (`src/config.js`)

L’URL de base est résolue dans cet ordre :

1. `expo.extra.apiBaseUrl` dans **`app.json`** (builds de prod / APK)  
2. variable d’environnement **`EXPO_PUBLIC_API_BASE_URL`** (surcharge dev)  
3. fallback **`http://localhost:4000`**

Dans le dépôt, `app.json` contient un exemple d’URL de production : `https://agrismart-backend-xbnw.onrender.com` (à adapter si tu changes d’hébergeur).

### 3.4 Navigation (`src/navigation/RootNavigator.js`)

- **Sans token** : pile **Auth** — `Login` → `Register` → `ForgotPassword` → `ResetPassword` (tous sans barre d’en-tête native).
- **Avec token** : onglets **MainTabs** — `Home`, `Diagnose`, `History`, `Guides` ; en plus, en pile globale : `Analysis`, `Result`, `GuideDetail`, `Settings`.

**États de chargement** : si `authToken` est en cours de restauration depuis le stockage, un écran plein avec `ActivityIndicator` s’affiche.

### 3.5 Écrans (résumé fonctionnel)

| Écran | Fichier | Rôle |
|-------|---------|------|
| Accueil | `HomeScreen.js` | Titre, tagline, bascule langue, raccourcis diagnostic / guides, 2 derniers diagnostics locaux, lien vers paramètres |
| Diagnostic | `DiagnoseScreen.js` | Prise de photo / galerie, aperçu, préparation image, navigation vers `Analysis` |
| Analyse | `AnalysisScreen.js` | Appel `analyzeImage` (ML), construction objet `diagnosis`, navigation `Result` ou erreur classifiée |
| Résultat | `ResultScreen.js` | Affichage diagnostic, barre de confiance ML, fiches maladie depuis `diseases.json`, enregistrement historique local |
| Historique | `HistoryScreen.js` | Liste des items AsyncStorage, ouverture `Result` |
| Guides | `GuidesScreen.js` | Liste des cultures (seed + persistance) |
| Détail guide | `GuideDetailScreen.js` | Sections par culture |
| Paramètres | `SettingsScreen.js` | Langue, déconnexion |
| Login / Register / Forgot / Reset | `LoginScreen.js` etc. | Appels `api.js` vers `/api/auth/*` |

### 3.6 Services

**`src/services/api.js`**

- Client axios, `baseURL: API_BASE_URL`, timeout 20s  
- `registerUser`, `loginUser`, `forgotPassword`, `resetPassword`

**`src/services/mlService.js`**

- `analyzeImage({ uri, base64, authToken })` :
  - **Android / iOS** : si `base64` dispo, **`POST /api/ai/predict/ml-json`** avec `{ imageBase64 }` (contourne des soucis multipart Axios sur Android) ; sinon **multipart** vers **`POST /api/ai/predict/ml`**.
  - **Web** : form-data avec blob depuis base64.
- Jusqu’à **4 tentatives** avec attente 8s sur erreurs réseau / timeout / 502–504.
- `buildDiagnosisFromMl` : formate `plant_name`, `health_status`, `care_tips` (ar/fr), `ml_prediction`, `ml_top_predictions`, `source: 'ml'`.
- Garde-fou : sur mobile, si `API_BASE_URL` contient `localhost` / `127.0.0.1`, erreur explicite (inviter à configurer l’IP LAN dans `app.json`).

**Remarque** : le flux courant de l’app n’appelle **pas** `POST /api/ai/predict` (multipart avec sauvegarde serveur du rapport) mais **`/predict/ml` ou `/predict/ml-json`**, donc **pas d’insertion** `plant_reports` depuis l’app dans ce chemin (voir backend).

### 3.7 État global (`src/context/AppContext.js`)

- `language` (défaut `fr` si rien en stock)  
- `history` (diagnostics)  
- `guides` (initialisé depuis `guidesSeed` si vide)  
- `authToken`  
- `loading` (bootstrap)  
- Actions : `updateLanguage`, `addDiagnosis`, `login`, `logout`

**Persistance** (`src/storage/storage.js`) : clés `agrismart_history_v1`, `agrismart_guides_v1`, `agrismart_language_v1`, `agrismart_auth_token_v1`.

### 3.8 Internationalisation

- Fichier **`src/i18n/strings.js`** — objets `ar` et `fr`, fonction `t(language, key)`  
- Mise en page **RTL** pour l’arabe sur plusieurs écrans (`textAlign`, `writingDirection`).

### 3.9 Données locales

- **`src/data/diseases.json`** — enrichissement des fiches (symptômes, traitement, etc.) via `diseaseLookup.js`  
- **`src/data/guides.js`** — `guidesSeed` (plusieurs cultures, sections bilingues)

### 3.10 Utilitaires

- `src/utils/image.js` — préparation / redimensionnement pour upload  
- `src/utils/diseaseLookup.js` — alignement prédiction ML ↔ entrées `diseases.json`  
- `src/utils/analysisErrors.js` — codes d’erreur homogènes pour l’UI

### 3.11 Thème

- `src/theme/colors.js`, `layout.js`, `spacing.js`  
- Composants réutilisables : `Card`, `PrimaryButton`, `SectionHeader`, `EmptyState`, `LanguageToggle`

### 3.12 Build (EAS)

- `eas.json` — profils `development`, `preview`, `production` (Android **APK**), `appVersionSource: remote`  
- `app.json` → `expo.extra.eas.projectId` pour EAS

---

## 4. Backend (Node.js / Express)

### 4.1 Fichier principal

- `backend/src/index.js`  
- CORS large, `express.json` limite **15mb**, `express.urlencoded`  
- Routes : `GET /health`, `GET /health/db` (debug PostgreSQL)  
- `app.use('/api/auth', authLimiter, authRoutes)`  
- `app.use('/api/ai', aiLimiter, aiRoutes)`  
- Écoute **`0.0.0.0:PORT`**, `PORT` défaut **4000**

### 4.2 Base de données (`backend/src/db.js`)

- Soit **`DATABASE_URL`** (SSL `rejectUnauthorized: false`, typique cloud)  
- Soit variables **`PGHOST`, `PGPORT`, `PGUSER`, `PGPASSWORD`, `PGDATABASE`**

### 4.3 Schéma SQL (`backend/sql/schema.sql`)

- **`roles`** — au moins `farmer`, `agronomist` (insertion si absent)  
- **`users`** — email, username unique, `password_hash`, `role_id`, `reset_token`, `reset_token_expires_at`  
- **`plant_reports`** — `user_id`, `image_url`, `diagnosis_json` (JSONB), `created_at`  
  - **Note** : `image_url` est défini **`NOT NULL`** dans le schéma fourni, alors que le code de route insère `null` (voir 6.3).

### 4.4 Authentification (`backend/src/routes/auth.js`)

| Méthode | Chemin | Description |
|--------|--------|-------------|
| POST | `/api/auth/register` | email (normalisé), username 2–50, mot de passe ≥8 avec lettre + chiffre ; rôle `farmer` si présent en base |
| POST | `/api/auth/login` | retourne `{ token: JWT }` |
| POST | `/api/auth/password/forgot` | code **6 chiffres**, valide **15 min**, envoi email via Nodemailer (voir env) |
| POST | `/api/auth/password/reset` | code + nouveau mot de passe (mêmes règles) |

- Validation **`express-validator`**  
- Mots de passe **bcrypt** (`utils/password.js`)  
- JWT signé (`utils/jwt.js`) — le middleware lit `Authorization: Bearer <token>`

**Rate limit auth** (`middleware/rateLimit.js`) : **10 requêtes / 15 min** par IP sur `/api/auth`.

### 4.5 IA / rapports (`backend/src/routes/ai.js`)

- Variable **`ML_SERVICE_URL`** (défaut `http://localhost:5000`)  
- Toutes les routes IA listées ici (sauf health) exigent **`requireAuth`** (JWT)

| Méthode | Chemin | Corps | Comportement |
|--------|--------|-------|----------------|
| POST | `/api/ai/predict` | multipart `image` | Proxy vers ML `POST /predict`, construit `diagnosis_json`, **INSERT** `plant_reports` (voir `image_url`) |
| POST | `/api/ai/predict/ml` | multipart `image` | Même prédiction ML, **pas d’insert** explicite dans le fichier montré — retourne `{ result }` |
| POST | `/api/ai/predict/ml-json` | JSON `{ imageBase64 }` | Idem, base64 |
| GET | `/api/ai/reports` | — | Liste `plant_reports` pour `user_id` (JWT) |
| GET | `/api/ai/ml/health` | — | Proxy `GET` ML `/health` (sans auth sur cette route) |

- Multer en mémoire, taille max **10 Mo** par fichier  
- Timeout axios vers ML **120s** (prédiction)  
- `buildDiagnosis` aligne la structure avec ce que l’app attend (ar/fr, `ml_prediction`, etc.)

**Rate limit AI** : **25 requêtes / minute** par IP sur `/api/ai/*`.

### 4.6 Dépendances backend (extrait `backend/package.json`)

`express`, `cors`, `dotenv`, `pg`, `bcryptjs`, `jsonwebtoken`, `multer`, `axios`, `form-data`, `express-rate-limit`, `express-validator`, `nodemailer`

---

## 5. Service ML (Python / Flask)

### 5.1 Fichiers clés

- `ml/app.py` — API HTTP  
- `ml/scripts/predict.py` — `PlantDiseasePredictor`, LiteRT, prétraitement 224×224  
- `ml/models/` — attendu : `agrismart_plant_model.tflite`, `class_names.json`, optionnel `label_map.json`  
- `ml/requirements.txt` — `flask`, `flask-cors`, `gunicorn`, `Pillow`, `numpy`, `ai-edge-litert`

### 5.2 Endpoints Flask

| Méthode | Chemin | Comportement |
|--------|--------|--------------|
| GET | `/health` | `model_loaded` + `num_classes` si modèle OK, sinon message sans modèle |
| GET | `/classes` | Liste des classes + `label_map` si modèle chargé (503 sinon) |
| POST | `/predict` | Fichier `image` (jpg/png/webp/bmp) ; réponse `{ success, result }` avec `prediction` + `top_predictions` |

### 5.3 Modèle

- **Inférence** via **`ai_edge_litert`** (interpréteur TFLite), pas TensorFlow complet en prod  
- Taille d’entrée **224×224**, RGB, float32  
- Architecture documentée côté README backend : **MobileNetV2** (entraînement / fine-tuning hors dépôt — seuls les artefacts `models/` comptent pour l’exécution)

---

## 6. Incohérences et points d’attention (production)

1. **`plant_reports.image_url`** (schéma `NOT NULL`) vs insertion **`null`** dans `POST /api/ai/predict` — la requête SQL peut échouer tant que le schéma n’est pas assoupli ou qu’une URL factice / upload n’est pas fourni.  
2. **App mobile** : n’utilise **pas** `GET /api/ai/reports` — l’historique est **uniquement local** ; le rapport côté serveur (si utilisé) ne reflète pas l’expérience utilisateur actuelle.  
3. **Endpoint** `/api/ai/predict` vs `/predict/ml*` — seuls certains clients qui envoient le **multipart** vers `/api/ai/predict` rempliront `plant_reports` ; l’app actuelle appelle plutôt **`/predict/ml-json`** ou **`/predict/ml`**.  
4. **Sécurité** : CORS est ouvert (`app.use(cors())`) — à restreindre si API publique.  
5. **Confidentialité** : mots de passe gérés par email en clair pour debug serveur côté reset — vérifier les pratiques de journalisation en prod.

---

## 7. Variables d’environnement (référence)

### Backend (typique)

- `PORT` — port HTTP (défaut 4000)  
- `DATABASE_URL` **ou** `PGHOST` / `PGPORT` / `PGUSER` / `PGPASSWORD` / `PGDATABASE`  
- `JWT_SECRET` (et durée côté `jwt.js` si paramétrée)  
- `ML_SERVICE_URL` — URL du service Flask (ex. `http://localhost:5000`)  
- SMTP (pour reset) : `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` (noms exacts à confirmer dans `email.js` / `.env.example` du projet)

### Service ML

- `PORT` ou `ML_PORT` — défaut 5000 dans `app.py`

### Mobile (Expo)

- `EXPO_PUBLIC_API_BASE_URL` — optionnel, surcharge pour dev

---

## 8. Fichiers de documentation annexes (dans `docs/`)

- Diagrammes / séquence / use case / Gantt (PlantUML)  
- CSV Gantt (versions propres à Excel)  
- Ce fichier : **vue consolidée** de toute l’app

---

## 9. Résumé en une phrase

**AgriSmart** est une app Expo bilingue qui envoie une photo de feuille au backend, lequel appelle un service **TFLite (MobileNetV2)** pour classer la plante / maladie ; l’historique des diagnostics est stocké sur le téléphone, tandis que l’authentification et des rapports optionnels côté serveur reposent sur **PostgreSQL** et **JWT**.

---

*Généré pour la version 1.0.0 — Mettre à jour ce document lors d’évolutions majeures (auth, schéma DB, routes ML, sync historique).*
