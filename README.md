# QUIBO AI Chat

QUIBO is a mobile-friendly AI chat interface with a Node.js Gemini streaming backend and Firebase Authentication.

## Features
- Firebase email/password sign-up and login
- Google sign-in and password reset
- Sign-out and per-account local chat history
- Firebase ID-token verification on the backend before chat requests
- Gemini responses streamed from the server (API key is not sent to the browser)

## 1. Create Firebase project
1. Create a project in the Firebase Console and add a **Web App**.
2. In Authentication -> Sign-in method, enable **Email/Password** and **Google**.
3. In Authentication -> Settings -> Authorized domains, add your deployed website domain (and `localhost` for local testing).
4. Copy the Web App config into `window.QUIBO_FIREBASE_CONFIG` in `quibo.html` (replace the placeholder values). These web config values identify your Firebase app; they are not server credentials.
5. In Project settings -> Service accounts, generate a private key. Keep it secret. Set the full service-account JSON as the `FIREBASE_SERVICE_ACCOUNT_JSON` environment variable on the server. Never commit it.

## 2. Configure Gemini
Set `GEMINI_API_KEY` in your hosting provider's environment variables. Optionally set `GEMINI_MODEL`. Do not put the Gemini key in `quibo.html`.

## 3. Run locally
Requires Node.js 18+.

```bash
npm install
cp .env.example .env
# Edit .env and set GEMINI_API_KEY and FIREBASE_SERVICE_ACCOUNT_JSON
npm start
```

Open `http://localhost:3000`.

## 4. Deploy
Deploy this repository as a Node.js web service with `npm install` and `npm start`. Configure `GEMINI_API_KEY` and `FIREBASE_SERVICE_ACCOUNT_JSON` as private environment variables in the host dashboard. Do not upload `.env` or a service-account JSON file.

## Notes
- Chat history is currently stored locally in the browser and separated by Firebase user ID. It is not yet synced across devices.
- Firebase sign-in requires a valid Firebase Web App config and enabled providers.
- The backend refuses chat requests unless Firebase Admin token verification is configured.
