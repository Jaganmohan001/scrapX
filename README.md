# ScrapX

ScrapX is a MERN starter for managing end-of-life vehicle recycling from registration through settlement.

## Requirements

- Node.js 20.19+
- MongoDB running locally, or a MongoDB connection string

## Run locally

1. Set `MONGODB_URI` and a random `JWT_SECRET` in `backend/.env`, using `backend/.env.example` as a reference. If `backend/.env` already exists, add the setting without overwriting existing values.
2. From this folder, install dependencies:

   ```sh
   npm run install:all
   ```

3. Start the API and React app:

   ```sh
   npm run dev
   ```

The web app is at `http://localhost:5173`; the API is at `http://localhost:5000/api`.
Create an account from the sign-in screen. Passwords are hashed before storage; API routes require a signed-in session. Set a stable `JWT_SECRET` to keep sessions valid across server restarts.

This MVP does not yet include role-based access control or a production payment provider. Add those before public deployment.

## Project layout

```text
ScrapX/
├── frontend/
│   ├── src/
│   └── package.json
├── backend/
│   ├── src/
│   ├── server.js
│   └── package.json
└── README.md
```

## Main workflows

- Register an owner and vehicle with a scrap request.
- Calculate an indicative scrap value based on vehicle type, age, condition, and fuel.
- Upload vehicle documents to a request.
- Schedule pickup and track request/recycling status.
- Record inspection results, settle payments, and review reports from the API.
- Create an account and sign in with a username and password.

The dashboard uses live API data. MongoDB must be available before creating or listing records.
