# Quiz app

Online quiz and proctored exam app for faculty and students, sized for about 200 users.

## Quick preview

`npm run preview` builds the screens, starts a private MySQL in `data/mysql` and serves the app with demo accounts on http://localhost:3000. The accounts and their passwords are in `scripts/preview.mjs`.

## Run locally

Needs Node 22+ and MariaDB 10.11+ or MySQL 8.

1. `npm install`
2. Copy `.env.example` to `.env` and fill it in.
3. `npm run migrate`
4. `npm run setup:faculty -- EMP001 "Full Name"`
5. `npm run dev`

For the screens while coding, run `npm run dev -w client` beside the server and open http://localhost:5173.
`npm run build` builds the client into `client/dist`, which the server then serves.

## Proctoring files

The face and phone checks run in the student's browser with MediaPipe Tasks Vision 0.10.21. The two models are in `client/public/proctor/0.10.21/models` (BlazeFace short range, EfficientDet-Lite0 int8, from Google's `mediapipe-models` storage). The WebAssembly beside them is copied from the installed package at build time. Nothing is loaded from another site.

## Tests

Both need a MySQL server you can freely create and drop `*_test` databases on.
Set `TEST_DATABASE_URL` (without a database name), for example `mysql://root:password@127.0.0.1:3306`.

- `npm test` camera-check logic and API tests, including refusals.
- `npm run build && npm run test:e2e` browser test: sign-in, first password change, role guards, proctoring with the browser's pretend camera, themes, and layout at 320, 375, 768 and 1280 px in light and dark.

## Layout

- `server/` Express API: `routes → controllers → services → models`, one folder per feature in `src/modules`.
- `client/` React app. Themes live in `src/theme/themes.js`; the clay, soft and glass materials in `src/styles/materials.css`.
- `e2e/` browser test.
- `deploy/` server setup (Ubuntu, Windows Server, Railway), backup, restore and health check.
- `scripts/load-test.mjs` a mass quiz start against a real server process.
