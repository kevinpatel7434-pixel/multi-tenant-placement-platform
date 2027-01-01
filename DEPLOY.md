# Deploying to Vercel

The app is ready to import into Vercel as it is. Nothing is deployed yet; these are the steps for when you want to.

If you already have a MongoDB Atlas cluster, start at step 1. If you do not, do step 0 first.

**The connection string is a secret.** Do not paste it into chat or email. It goes into Vercel's
Environment Variables screen, which is where the app reads it. If you would rather have it handled
for you, it goes through the secure link Instinct sends you, not a message.

## 0. Create a cluster (skip this if you already have one)

1. Sign in to Atlas and choose **Create** under *Database Deployments*, then the **M0 Free** tier.
2. Create a database user when asked and keep the password. This is the database user, not your Atlas login.
3. Go to **Network Access → Add IP Address → Allow access from anywhere** (`0.0.0.0/0`). Vercel has no fixed address, so anything narrower will fail.

## 1. Copy the connection string from Atlas

1. In Atlas open your cluster, then **Connect → Drivers**.
2. Copy the string. It looks like:

   ```
   mongodb+srv://<user>:<password>@cluster0.xxxxx.mongodb.net/?retryWrites=true&w=majority
   ```

3. Put your database password in place of `<password>`, and add the database name after the host:

   ```
   mongodb+srv://placement:secret@cluster0.xxxxx.mongodb.net/campus_placement?retryWrites=true&w=majority
   ```

   If the password contains `@`, `:`, `/` or `#`, URL-encode it first (`@` becomes `%40`).

4. Check **Network Access** while you are there. If `0.0.0.0/0` is not listed, add it, or the Vercel
   deployment will fail to reach the database and the API will answer 503.

## 2. Add it to Vercel and import the repo

1. Push this repo to GitHub if it is not there yet.
2. In Vercel choose **Add New → Project**, pick the repo, press **Import**.
3. Do not change the build settings. `vercel.json` sets them:
   - install: installs the client and server packages
   - build: builds the Angular client
   - output: `client/dist/client/browser`
   - `/api/*` goes to the serverless function in `api/index.js`
   - every other path falls back to `index.html`, so refreshing on `/tpo/students` still loads the app
4. Open **Environment Variables** and add:

   | Name | Value |
   | --- | --- |
   | `MONGODB_URI` | the Atlas connection string from step 1 |
   | `MONGO_DB` | `campus_placement` (optional, this is the default) |
   | `MONGO_EMBEDDED` | `false` (recommended; prevents a hosted deployment from silently starting a throwaway database) |
   | `APP_URL` | `https://<your-project>.vercel.app` (used in notification and password-reset links) |

5. Press **Deploy**. The first build takes a couple of minutes.

## 3. First run

- The database starts empty. The API creates its collections and seeds the demo data on the first request, exactly like on your PC.
- Open `https://<your-project>.vercel.app/api/health`. You should see `"ok": true` and `"database": "external"`. A 503 there means the connection string or the Atlas network access is wrong.
- Sign in with the demo accounts (`tpo@tapi.edu` / `demo123` and the rest).

## On your own PC

Nothing changes. With no `MONGODB_URI` set, the server starts its own embedded MongoDB in `server/.mongo-data`, so `npm start` still works with no setup.

If a URI *is* set and cannot be reached, the server stops with a clear error instead of quietly starting an embedded database. That is deliberate: a hosted deploy should fail loudly rather than run on a throwaway database.

## Environment variables

| Variable | Where | Default | What it does |
| --- | --- | --- | --- |
| `MONGODB_URI` | Vercel, or `server/.env` | none | MongoDB connection string. Takes priority over `MONGO_URI`. |
| `MONGO_URI` | `server/.env` | `mongodb://127.0.0.1:27017/campus_placement` | Older name for the same thing, still honoured. |
| `MONGO_DB` | either | `campus_placement` | Database name. |
| `PORT` | Node server | `3000` | Port for the local server. Ignored on Vercel. |

## What is not on Vercel

- Resumes and college logos upload to local disk by default. Serverless disk is read-only, so set the Cloudinary keys (see `server/.env.example`) if either upload must work in production. The seeded demo logos ship as files in `server/seed-assets/logos/`, so they keep working either way.
- Email and SMS fall back to the console log unless SMTP or SMS credentials are set.

## Vercel environment checklist

For a complete hosted setup, add these variables when the matching features are needed:

| Name | Required for |
| --- | --- |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Resume and college-logo uploads |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | Email notifications |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM`, `SMS_PROVIDER` | SMS notifications |

Cloudinary is strongly recommended on Vercel because serverless filesystem writes are temporary.
Set `SMS_PROVIDER=twilio` to enable Twilio; leave notification credentials unset to keep console-mode
logging. Never put real credentials in `DEPLOY.md`, `.env.example`, or source control.
