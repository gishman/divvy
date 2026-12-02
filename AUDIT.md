# Divvy Beta v1 — Pre-Release Audit Report

**Audit Date:** December 2, 2026  
**Target Milestone:** Google Play Closed Testing (`.aab`) by December 11, 2026  
**Branch Audited:** `release/beta-v1`  

> **Executive Summary:** This repository (`e:\Projects\divvy`) is currently a **browser-based web monorepo** (Vite + React 19 + Node.js/Express + Socket.IO + PostgreSQL) and contains **no React Native or Expo mobile project**. To ship a signed Android App Bundle (`.aab`) targeting SDK 36+ by December 11, a mobile client shell (Expo/React Native or a wrapped Android build) must be created and wired to a deployed HTTPS backend, alongside production auth/OTP delivery and Google Play configuration.

---

## 1. Architecture & Current State

### Folder Structure & Monorepo Setup
The repository is a root npm workspaces monorepo (`package.json`, `"version": "0.1.0"`, `"type": "module"`) with three workspaces:
- **`shared/` (`@divvy/shared`):** Pure ESM JavaScript domain logic shared between client and server:
  - `shared/src/money.js` — Integer-cent conversions (`toCents`, `centsToInput`, `formatCents`) and zero-penny-loss allocation (`distribute`).
  - `shared/src/contacts.js` — Composite identity (`contactKey` = `phone|email`), E.164-style `normalizePhone`, `normalizeEmail`, `validateContact`, `maskEmail`, `maskPhone`.
  - `shared/src/receipt.js` — Receipt model (`ADJUSTMENT_KINDS`, `computeReceiptTotals`, `receiptFingerprint`, `tipFromPercent`).
  - `shared/src/split.js` — Three-rule split engine (`computeSplit`, `deriveStatus`, `checkAllocations`, `describeAllocation`).
  - `shared/src/receiptParser.js` — Regex-based raw OCR line parser (`parseReceiptText`).
  - `shared/test/split.test.js` — 10 unit tests (`node --test`), all passing.
- **`server/` (`@divvy/server`):** Node.js/PostgreSQL backend **living in this same repository**:
  - `server/src/index.js` — Express `5.1.0` + `http.createServer` + Socket.IO `4.8.0` server, auto-runs `migrate()` on boot, serves `client/dist` statically if present.
  - `server/src/db.js` & `server/src/migrate.js` — `pg` (`^8.13.0`) connection pool and SQL migration runner (`server/migrations/001_init.sql`).
  - `server/scripts/dev-db.js` — Local dev convenience using `embedded-postgres` (`^17.0.0-beta.0`) with data stored in `server/.pgdata/`.
  - `server/src/routes/` — `auth.js`, `contacts.js`, `divvys.js`, `ocr.js`.
  - `server/src/realtime.js` — Socket.IO rooms (`user:<contactId>` and `divvy:<divvyId>`) with JWT handshake verification.
  - `server/src/notify.js` — Pluggable OTP delivery (`console` | `twilio` for SMS; `console` | `sendgrid` | `smtp` via `nodemailer` for Email).
  - `server/test/rateLimit.test.js` — 1 test (`node --test`), passing.
- **`client/` (`@divvy/client`):** Web SPA (not React Native / Expo):
  - Built with **Vite `^8.3.0`**, **React `^19.2.8`**, `react-dom` `^19.2.8`, `react-router-dom` `^7.9.0` (installed in `client/package.json` but unused in `client/src/App.jsx`), `socket.io-client` `^4.8.0`, and `tesseract.js` `^6.0.0`.
  - Uses browser DOM APIs throughout (`window`, `document`, `localStorage`, `<input type="file">`, HTML/CSS, `navigator.clipboard`).
- **`img/`:** Contains `img/divvy_logo1.jpg`, `img/logo/mytongo.png`, `img/logo/mytongo600.png`.

### React Native / Expo Setup
- **Absent.** There are **zero** React Native or Expo files or packages in the repository (`expo`, `react-native`, `app.json`, `app.config.js`, `eas.json`, `android/`, `ios/` do not exist).

### Tesseract.js OCR Implementation
- **Client-side (Web Worker):** Both `client/src/components/ReceiptScannerModal.jsx` (lines 44–59) and `client/src/components/SimpleView.jsx` (lines 309–319) invoke `createWorker('eng', 1, { logger })` from `tesseract.js` (`^6.0.0`) directly on a browser `File` object, then pass `ret.data.text` to `parseReceiptText()` from `@divvy/shared`.
- **Server-side fallback (`POST /api/ocr`):** `server/src/routes/ocr.js` (authenticated via `requireAuth`) accepts multipart `image` uploads up to 12 MB (`multer.memoryStorage()`), runs a serialized singleton Node `tesseract.js` worker (`createWorker('eng')`), and returns `{ text, parsed, engine: 'server' }`.
- **Mobile implication:** `tesseract.js` client-side workers rely on browser Web Workers, WASM, and DOM image decoding; they will **not** run directly in a native React Native (Hermes) runtime without either routing OCR through `POST /api/ocr` or swapping to a native OCR library (e.g., ML Kit) / WebView bridge.

---

## 2. Working vs. Incomplete Features

Auditing the core loop and supporting flows across `client/src/` and `server/src/`:

| Flow / Step | Status | Implementation Details & Gaps |
| :--- | :--- | :--- |
| **1. Camera / Gallery Receipt Capture** | **Incomplete (Web-only `<input type="file">`)** | `ReceiptScannerModal.jsx` (line 191) and `SimpleView.jsx` (line 609) use `<input type="file" accept="image/*" />` and drag-and-drop. No `capture="environment"` attribute, no native camera viewfinder, no `expo-camera` / `expo-image-picker`, and no Android runtime permission handling. |
| **2. Tesseract.js OCR Parsing** | **Complete (Web/Node); Broken for Native RN** | Client worker + `POST /api/ocr` fallback + `parseReceiptText` work for web `File` uploads. **Gaps:** (a) Client `tesseract.js` cannot run directly in React Native Hermes; (b) `ReceiptScannerModal.jsx` (lines 95–99) silently populates fake sample items (`Item 1 $15.00`, `Tax $1.25`, `Tip $3.00`) if OCR returns 0 items; (c) `SimpleView.jsx` (lines 325–329) swallows server OCR fallback failures silently without user feedback; (d) `POST /api/ocr` requires auth, so unauthenticated demo users cannot reach server OCR fallback. |
| **3. Item / Tax / Tip Editing** | **Complete (Web UI + API)** | `SimpleView.jsx` (Step 0) and `ReceiptView.jsx` (Advanced Workbench) support adding, deleting, and editing line item descriptions/prices, tax, and tip (with 15/18/20% presets), plus auto-calculated subtotal and grand total via `PUT /api/divvys/:id/receipt`. **Gaps:** `ReceiptView.jsx` (line 88) uses browser `confirm()`; `SimpleView.jsx` `handleUpdateTipMisc` (lines 286–298) collapses all non-tax adjustments into a single `Tip / Misc` entry (dropping any `fee`/`discount` rows parsed by OCR). |
| **4. Participant Assignment** | **Complete (Web UI + Engine + API)** | `SimpleView.jsx` (Steps 1 & 2) supports party count `+`/`-`, progressive email/phone fields, pointer drag-and-drop (`document.elementFromPoint`) and tap-to-assign equal shares (100% → 50% → 33.3%). `ReceiptView.jsx`, `PartiesList.jsx`, `AssignItemModal.jsx`, and `AssignRemainingModal.jsx` support item-level and pool-level `amount`, `percent`, and `share` allocations backed by `POST /api/divvys/:id/allocations` and `@divvy/shared`. **Gaps:** Pointer drag-and-drop relies on DOM APIs (`getBoundingClientRect`, `elementFromPoint`) that must be adapted for React Native; `AssignItemModal.jsx` / `AssignRemainingModal.jsx` close immediately on submit before backend validation errors return. |
| **5. Split Summary & Share / Settle Up** | **Partially Wired / Stubbed** | Per-party totals (`itemsCents`, `extrasCents`, `poolCents`, `totalCents`), `OrbitalWheel.jsx`, and `paid` status toggles (`PATCH /api/divvys/:id/parties/:partyId`) are complete. `PaymentModal.jsx` generates `venmo.com`, `cash.app`, and `paypal.me` URLs and copies a summary via `navigator.clipboard?.writeText()`. **Missing/Stubbed:** (a) No native OS share sheet (`Share.share`) for split summaries; (b) **PayPal Business checkout is a stub** — `PaymentModal.jsx` (lines 344–346) renders only a static informational banner, and `VITE_PAYPAL_CLIENT_ID` / `PAYPAL_CLIENT_ID` / `PAYPAL_CLIENT_SECRET` are never referenced in app code; (c) No shareable invite link / deep-link route to join a divvy (only duplicate-receipt detection via `POST /api/divvys/:id/join`). |
| **Auth / OTP Onboarding** | **Working in Dev; Blocked in Prod Config** | `AuthModal.jsx` + `server/src/routes/auth.js` implement email/phone OTP registration, login, and multi-profile disambiguation. Unauthenticated users silently enter `DEMO_DIVVY` / `DEMO_USER` in-memory mode (`client/src/App.jsx`). In production, OTP delivery will fail because `SMS_PROVIDER` and `EMAIL_PROVIDER` are set to `console`. |
| **Contacts, History, Realtime** | **Complete (Web)** | `ContactsModal.jsx`, `HistoryModal.jsx`, and Socket.IO (`client/src/realtime.js`, `server/src/realtime.js`) are wired. Uses `localStorage` for JWT (`divvy_auth_token`) and browser `confirm()`/`alert()`. |
| **Gamification (Hall of Fame)** | **Stubbed (v1.1 Scope)** | `GamificationModal.jsx` evaluates hardcoded client-side thresholds on `divvys.length` (`>= 1`, `>= 2`, `>= 3`) and `myPaid` rather than real item/category analytics. |

---

## 3. Hardcoded URLs, Secrets & Env Gaps

Every item below will break or pose a security/operational failure on a physical Android device or production deployment:

1. **Relative API & WebSocket URLs (Critical on Android):**
   - `client/src/api.js` (lines 33, 86): `fetch(path, config)` and `fetch('/api/ocr', ...)` use relative `/api/...` paths with no `VITE_API_URL` or `EXPO_PUBLIC_API_URL` base URL configuration.
   - `client/src/realtime.js` (line 17): `io({ auth: { token }, ... })` defaults to `window.location.origin` with no configurable backend URL.
   - `client/vite.config.js` (lines 19–20): Hardcodes `'/api': 'http://localhost:4000'` and `'/socket.io': { target: 'http://localhost:4000', ws: true }` for local Vite dev only.
   - **Device Impact:** On a physical Android device (native RN `fetch` or local WebView), relative paths and `localhost` resolve to the phone itself or fail with network errors. Production builds must point to an **HTTPS** API domain (Android 9+ blocks cleartext `http://` by default).

2. **`localhost` Database & Origin Defaults on Server:**
   - `server/.env` (line 3): `DATABASE_URL=postgres://postgres:postgres@localhost:54329/divvy` (points to local `embedded-postgres`).
   - `server/src/config.js` (line 5): Fallback `postgres://postgres:postgres@localhost:5432/divvy`.
   - `server/.env` (line 8) & `server/src/config.js` (line 6): `CLIENT_ORIGIN=http://localhost:5173`. Production CORS must allow the hosted web/WebView origin and handle native requests without an `Origin` header cleanly.
   - `server/src/index.js` (line 57): Startup log prints `http://localhost:${config.port}`.

3. **Missing / Default Production Secrets & Crash Guard:**
   - `server/.env` (line 10): `JWT_SECRET=dev-only-change-me` and `NODE_ENV=development`.
   - `server/src/config.js` (lines 28–30): Explicitly throws `Error('JWT_SECRET must be set in production')` if `NODE_ENV === 'production'` and `JWT_SECRET` is unchanged—meaning the server will crash on startup if deployed with current env values.

4. **Unconfigured OTP Delivery Providers (Blocks Sign-In/Registration in Prod):**
   - `server/.env` (lines 16–33): `SMS_PROVIDER=console`, `EMAIL_PROVIDER=console`; `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM`, `SENDGRID_API_KEY`, `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS` are all blank.
   - `server/src/routes/auth.js` (line 48): `devCode` is **only** returned in non-production (`!config.isProd && isConsoleDelivery(channel)`). Setting `NODE_ENV=production` without configuring Twilio, SendGrid, or SMTP makes account registration and login impossible.

5. **Missing Client `.env` & Unused PayPal Env Vars:**
   - No `client/.env` file exists (only `client/.env.example` with blank `VITE_PAYPAL_CLIENT_ID=`).
   - `PAYPAL_CLIENT_ID` and `PAYPAL_CLIENT_SECRET` in `server/.env` are blank and unused.

6. **Browser-Only Storage:**
   - `client/src/api.js` (`localStorage.getItem('divvy_auth_token')`), `PaymentModal.jsx` (`divvy_handles_*`), and `SimpleView.jsx` (`divvy_simple_drag_*`) depend on `localStorage`, which does not exist in native React Native (requires `expo-secure-store` for JWT and `AsyncStorage` for preferences).

7. **Git Hygiene Risk (`server/.env` and `server/.pgdata` Tracked):**
   - There is no root `.gitignore` (only `client/.gitignore`). `git ls-files` confirms `server/.env` and the entire `server/.pgdata/` binary directory are **committed and tracked in Git**. Production secrets must never be placed in `server/.env` if it remains tracked.

---

## 4. Google Play AAB & SDK 36 Readiness

Checking `app.json` / `app.config.js`, `eas.json`, and `package.json`:

| Requirement | Current State | Status |
| :--- | :--- | :--- |
| **`app.json` / `app.config.js`** | File does not exist anywhere in repo | ❌ Missing |
| **`eas.json`** | File does not exist anywhere in repo | ❌ Missing |
| **Expo / React Native in `package.json`** | Neither root `package.json` nor `client/package.json` contains `expo`, `react-native`, or Android native dependencies | ❌ Missing |
| **Permanent `android.package`** | Not configured (e.g., `com.divvy.app` / reverse-DNS package ID) | ❌ Missing |
| **`android.versionCode`** | Not configured (must be integer `>= 1`, incremented per Play upload) | ❌ Missing |
| **`targetSdkVersion >= 36`** | Not configured (no `expo-build-properties` or Gradle `targetSdkVersion` / `compileSdkVersion` set to `36`) | ❌ Missing |
| **Camera & Gallery Permissions** | Not configured (`android.permission.CAMERA`, `READ_MEDIA_IMAGES` / Android Photo Picker via `expo-camera` / `expo-image-picker` plugins) | ❌ Missing |
| **EAS `production` `.aab` Profile** | Not configured (`eas.json` must define `build.production.android.buildType: "app-bundle"`) | ❌ Missing |
| **Play Store Signing & Listing Assets** | No upload keystore / EAS credentials configured; no 512×512 app icon, adaptive foreground/background icon, 1024×500 feature graphic, phone screenshots, or hosted Privacy Policy URL | ❌ Missing |

---

## 5. Prioritized Action Plan (P0 Blockers First)

**Target:** Signed, crash-free `.aab` (`targetSdkVersion >= 36`) uploaded to Google Play Closed Testing by **December 11, 2026** (9 days from today).

### Strictly Scoped Out for v1.1 (Do NOT Build Before Dec 11)
- ❌ PayPal Business automated SDK checkout (`PaymentModal` static banner / deep links to `venmo.com`, `cash.app`, `paypal.me` only, or simple native share sheet).
- ❌ Gamification / Hall of Fame (`GamificationModal.jsx` real analytics & badges).
- ❌ Drag-parties-to-price alternate drag mode and opaque/outline drag box style settings.
- ❌ Complex desktop-style `OrbitalWheel` SVG / dual workbench mode (ship the streamlined 3-step Simple flow on mobile first).
- ❌ Offline-first local SQLite sync engine (require network for auth/sync, or keep clear offline error banner).

### P0 — Critical Blockers (Must Complete to Build, Run, & Upload `.aab`)

1. **Bootstrap Expo / React Native App & Play Build Config (Day 1–2):**
   - Create an Expo workspace (e.g., `mobile/` using an Expo SDK that supports Android **API 36 / Android 16**, or configure `expo-build-properties` with `"android": { "compileSdkVersion": 36, "targetSdkVersion": 36 }`).
   - Add `app.json` / `app.config.js` with permanent `android.package` (e.g., `com.yourorg.divvy`), `version: "1.0.0"`, `android.versionCode: 1`, app icon & adaptive icon.
   - Add `eas.json` with a `production` profile specifying `"android": { "buildType": "app-bundle" }`.
   - Install `expo-camera` and/or `expo-image-picker` and declare `CAMERA` / media permissions in `app.json` plugins.
   - *Shortcut option if 9-day native UI rewrite is too risky:* Wrap the mobile-responsive Vite web app in a thin Expo `react-native-webview` shell **or** Capacitor Android project with native camera/image bridge—however, if staying pure Expo/RN, reuse `@divvy/shared` directly (it is pure JS with zero DOM dependencies).

2. **Deploy Backend to HTTPS & Managed PostgreSQL (Day 2–3):**
   - Provision a managed PostgreSQL 13+ database and deploy `server/` to an HTTPS host (e.g., Railway, Render, Fly.io, Cloud Run).
   - Set production environment variables: strong `JWT_SECRET`, `NODE_ENV=production`, `DATABASE_URL`, and `CLIENT_ORIGIN`.
   - Remove `server/.env` and `server/.pgdata/` from Git tracking and add a root `.gitignore`.

3. **Configure Real OTP Delivery for Production Auth (Day 3):**
   - Configure `EMAIL_PROVIDER` (`sendgrid` or `smtp`) and/or `SMS_PROVIDER` (`twilio`) with valid credentials in production so 6-digit verification codes actually reach beta testers (since `devCode` is disabled in `NODE_ENV=production`).
   - *Alternative for Closed Testing:* Add a dedicated Google Play Reviewer demo login bypass/test credential if Play Review requires testing without personal SMS/email.

4. **Eliminate Hardcoded `localhost`/Relative URLs & `localStorage` (Day 3–4):**
   - Introduce `EXPO_PUBLIC_API_URL` (HTTPS) in the mobile client for REST (`api.js`) and Socket.IO (`realtime.js`).
   - Replace `localStorage` token storage with `expo-secure-store` (or AsyncStorage for non-sensitive settings) and remove `confirm()`/`alert()` browser calls.

5. **Wire Native Camera/Gallery Capture → Server OCR (`/api/ocr`) (Day 4–5):**
   - Replace `<input type="file">` + client-side `tesseract.js` Web Worker with `expo-image-picker` (`launchCameraAsync` + `launchImageLibraryAsync`) uploading compressed JPEG/PNG directly to `POST /api/ocr` (which already runs `tesseract.js` + `parseReceiptText` on the server).
   - Remove silent dummy fallback items on OCR failure; instead show a clear retry or "Enter items manually" prompt.

### P1 — High-Priority Beta v1 Polish & Crash Prevention (Day 6–7)

6. **Complete Core Loop Mobile Screens (Reusing `@divvy/shared`):**
   - Screen 1: Auth/Onboarding (Register/Verify/Login + Sign Out).
   - Screen 2: Receipt Review & Edit (Items, Tax, Tip, auto-calculated Subtotal & Grand Total; preserve adjustments rather than flattening non-tax adjustments).
   - Screen 3: Parties & Tap-to-Assign Split (tap item → tap parties for 100% / 50% / 33.3% equal split, plus basic per-party remainder/amount option).
   - Screen 4: Split Summary & Native Share (`React Native Share.share()` with itemized breakdown + external links for Venmo/Cash App/PayPal.Me via `Linking.openURL` + Mark Paid toggle).

7. **End-to-End Physical Android Device Verification (Day 7–8):**
   - Test on a physical Android device (Camera permission denial/grant, Gallery pick, OCR upload over cellular/Wi-Fi, real-time Socket.IO sync between two devices, back-button navigation, keyboard avoiding behavior).
   - Ensure zero uncaught promise rejections or red-screen crashes.

### P2 — Google Play Submission & Release (Day 8–11)

8. **EAS Production Build & Play Console Closed Testing Submission:**
   - Run `eas build --platform android --profile production` to generate the signed `.aab` (verify `targetSdkVersion >= 36` in the resulting bundle).
   - Complete Google Play Console Closed Testing requirements: Data Safety form (declare email/phone/receipt photos), Privacy Policy URL, App Access instructions for reviewers (test account/OTP instructions), store icon (512×512), feature graphic (1024×500), and ≥ 2 phone screenshots.
   - Upload `.aab` to Closed Testing track and invite testers before **December 11, 2026**.

---

## Appendix: `npx expo-doctor` Output

Command run: `npx.cmd --yes expo-doctor` (exit code `1`)

```text
Error: Cannot determine the project's Expo SDK version. This usually means the `expo` package is not installed. Install it with `npx expo install expo` and try again.
```
