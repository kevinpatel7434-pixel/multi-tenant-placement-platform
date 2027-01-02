# Campus Placement Platform

A multi-tenant campus placement system: skill verification, eligibility-checked placement drives, an
interview pipeline, placement analytics and subscription plans, for several colleges on one platform.

The project is a college submission. It runs on a normal PC with two commands and no database server
to install: the server creates its MongoDB database, its collections and the demo data the first time
it starts.

- **Front end:** Angular 19 (standalone components, signals, reactive forms, route guards)
- **Back end:** Node.js + Express 4, REST API under `/api/v1`
- **Database:** MongoDB (official driver), with an embedded MongoDB fallback so no server install is needed
- **Tests run while building it:** 75 API checks, 30 browser checks, 18 registration checks, 9 database persistence checks

Public routes: `/` is the first screen only, and the rest of the page lives at `/platform`, `/roles`,
`/access`, `/pipeline`, `/how`, `/plans` and `/faq`, each reachable from the public header.

Route notes: `/admin/platform` holds the admin sections that used to sit on the admin dashboard (user
management, announcements, job management, assessment settings, the charts and recent activity).
`/tpo/insights` holds the skill gap, pipeline funnel, placement policy and audit log that
used to sit on the TPO dashboard; the dashboard keeps the six numbers and a pipeline strip.

Two layout rules the app is built to, measured in a browser at 1366x650, 1366x768 and 1440x900:

- **Signed-in pages do not scroll.** The header and the nav are fixed; the content column is sized to
  the rest of the viewport. Long lists get one action row at the top (search, count) and a ten-row
  pager inside the card, with the page size shrinking to what fits.
- **Nothing scrolls sideways on a phone.** At 760px and below every table becomes one card per record,
  with the column heading as a label on each value and the row's action button full width. The
  breakpoint is 760 rather than 640 because a phone-width frame on the hosted demo reported a wider
  layout box and stayed a table, which clipped the button at the card edge.


## Project timeline

The project started on **25 December 2026, 4:15 PM IST**, when the feature guide was sent.

Elapsed time is computed, not typed. Run:

```bash
npm run timeline
```

As of the last update of this file (29 December 2026, 2:51 AM IST) it printed **3 days 10 hours 36 minutes**.
The number moves with the clock, so re-run the command rather than trusting the line above.

`CHANGELOG.md` keeps one dated entry per pass, which is where the total comes from.

---

## 1. Requirements

| What | Version | Notes |
| --- | --- | --- |
| Node.js | 20.19 or newer (22 LTS recommended) | `node -v` to check |
| npm | 10 or newer | ships with Node |
| MongoDB | optional | a local `mongod` or an Atlas URI; if none is reachable the app starts its own |

No compiler, no database server and no separate install step are needed. The embedded MongoDB
downloads a MongoDB binary once (about 120 MB on Windows), normally during `npm run setup` and
otherwise on the first start, and keeps it inside `server/node_modules/.cache/mongodb-memory-server`.
That is the only step that needs internet; after it the app runs offline.

## 2. Install and run

```bash
npm run setup     # installs server and client dependencies, builds the Angular app
npm start         # http://localhost:3000
```

`npm start` serves the built Angular app and the API from one process.

Development with hot reload:

```bash
npm run dev:server   # API on :3000
npm run dev:client   # Angular dev server on :4200, proxies /api to :3000
```

### Windows: the exact first run

Open **PowerShell** or **Command Prompt** in the project folder (the one with `package.json`):

```
npm run setup
npm start
```

Then open <http://localhost:3000>. The first `npm run setup` needs internet once, for two things:
npm packages, and the MongoDB binary the embedded database uses. Expect roughly 120 MB for that
binary; it is cached inside `server\node_modules\.cache\mongodb-memory-server`, so later runs do not
download it again.

Notes for Windows:

- Extract the zip to a plain folder such as `C:\projects\campus-placement-platform`. Avoid OneDrive,
  Desktop sync and very long paths: the database keeps its files in `server\.mongo-data` and a sync
  client can lock them.
- Windows shows a firewall prompt the first time Node listens on a port. Allow it on private networks.
- If the embedded database refuses to start with a missing DLL, install the **Microsoft Visual C++
  Redistributable 2015-2022** (a small installer, not a compiler). That is the only dependency a
  MongoDB binary can want on Windows.
- `.env` is optional. To create one, use `copy server\.env.example server\.env` (Command Prompt) or
  `Copy-Item server\.env.example server\.env` (PowerShell). Explorer will not let you rename a file
  to `.env`, so use one of those commands.
- All npm scripts are plain `node`/`npm` commands with no shell variables, so they run the same in
  Command Prompt, PowerShell and Git Bash.

### What happens on the first run

1. The server reads `server/.env` if it exists (otherwise it uses defaults).
2. It tries to connect to `MONGODB_URI` (used on Vercel / Atlas) or `MONGO_URI` (default `mongodb://127.0.0.1:27017/campus_placement`). If either is set and cannot be reached the server stops with an error instead of starting an embedded database.
3. If nothing is listening there, it starts an embedded MongoDB with its data in `server/.mongo-data/`
   and logs which one it used:

   ```
   [db] no MongoDB at mongodb://127.0.0.1:27017/campus_placement (connect ECONNREFUSED ...)
   [db] starting the embedded MongoDB, data in .../server/.mongo-data
   [db] embedded MongoDB is up at mongodb://127.0.0.1:41234/campus_placement
   [db] empty database, seeding the demo data
   [db] seeded 5 colleges and 18 students
   Campus placement platform on http://localhost:3000 (MongoDB: embedded)
   ```
4. Collections and indexes are created, and the demo data is inserted once.
5. Every later start reuses the same data. `GET /api/health` reports which database mode is in use.

## 3. Demo logins

Every demo account uses the password **demo123**. The login page also has one demo-view button per
role, which signs you in without typing anything.

| Role | Email | College |
| --- | --- | --- |
| Platform Super Admin | `admin@platform.edu` | global |
| TPO / College Admin | `tpo@tapi.edu` | Tapi Institute of Technology |
| TPO / College Admin | `tpo@narmada.edu` | Narmada College of Engineering |
| TPO / College Admin | `tpo@dumas.edu` | Dumas Institute of Design |
| TPO / College Admin | `tpo@surat.edu` | Surat Institute of Commerce (expired plan, read-only) |
| Student | `aarav.mehta@tapi.edu` | Tapi (the other seeded students follow the same pattern) |
| Recruiter | `hr@nexa.example.com` | Nexa Analytics (drives in several colleges) |
| Recruiter | `talent@zeta.example.com` | Zeta Systems |

Five colleges are seeded: Tapi (full data), Narmada, Dumas, Surat (expired subscription, so read-only)
and Rander Polytechnic (suspended, so its users cannot sign in).

## 4. Where the data lives, and how to reset it

| What | Where |
| --- | --- |
| Database (embedded mode) | `server/.mongo-data/` |
| MongoDB binary for embedded mode | `server/.mongo-bin/` |
| Connection settings | `server/.env` (copy `server/.env.example`) |
| Database name | `campus_placement` |

Three ways to reset the demo data:

1. **In the app:** sign in as the Super Admin and press **Reset demo data** on the dashboard.
2. **From the terminal:** `npm run db:reset`.
3. **From scratch:** stop the server, delete `server/.mongo-data/`, start again.

All three restore the same seed: 5 colleges, 18 students, 9 drives, 14 applications, the interview
rounds, badges, plans, subscriptions and audit rows.

### Resume uploads: Cloudinary, or local disk with no account

A student uploads one PDF resume from **My profile**. A new upload replaces the old one, and Delete
removes it from storage. PDF only, 5 MB, checked by extension, content type and the `%PDF-` header.

Two modes, chosen automatically from `server/.env`:

| Mode | When | Where the file goes | Where the URL points |
| --- | --- | --- | --- |
| Cloudinary | all three keys are set | `<cloud>/<tenantId>/resumes/<uuid>`, uploaded as an authenticated asset | a short-lived signed URL, built per request |
| Local disk | keys are empty (the default) | `server/uploads/<tenantId>/resumes/<uuid>.pdf` | `/api/v1/resumes/<studentId>` |

To use Cloudinary, sign in at <https://console.cloudinary.com>, open **Dashboard** and copy
**Cloud name**, **API Key** and **API Secret** into `server/.env`:

```
CLOUDINARY_CLOUD_NAME=your-cloud-name
CLOUDINARY_API_KEY=your-api-key
CLOUDINARY_API_SECRET=your-api-secret
```

The keys are read from the environment only; they are never written into the client, the database or
the zip. `GET /api/health` reports which mode is active under `resumes.mode`, and the profile page
says it too.

Who can open a resume: the student who owns it, a TPO of that student's own college, and a recruiter
who has one of that student's applications. Everyone else, including a student from another college
and a TPO of another college, gets a 404. The file is never served from a public folder, so the URL
alone does not open it. Uploads, replacements and deletes are written to the audit log as
`resume.uploaded`, `resume.replaced` and `resume.deleted`.

The hosted demo File has no server and cannot call Cloudinary, so there the resume control is a
read-only note: uploads work in this project version, not in the shared link.

### Finding a college by name, code or city

Both places that list colleges carry a search: the platform admin's **Colleges & plans** table and
the public "already on the platform" strip on the landing page. It matches a college by **name**, by
its **short code** (`TIT`, `NCE`, ...) and by **city**, case-insensitive, and it is debounced by
200ms so typing stays smooth. Results keep their logo, and on the strip a match also prints the
college name next to the logo. The count reads `1 of 5` while a query is active, and Clear (or
emptying the field) brings the full list back.

It is a text search over fields the platform already stores. There is no reverse-image search, no
logo matching and no upload-a-logo-to-identify-a-college: a placement platform has no use for that.

### College logos: one upload path, drawn wherever the college appears

A college can upload its logo when it registers, and later from its own dashboard (**Placement
dashboard → College logo**). It replaces or removes the logo from the same place. The logo is stored
by the same module as the resume upload (`server/src/storage.js`), so there is one upload path in the
project, not two. PNG, JPG or WebP, 1 MB, checked by content type and by the file's own magic bytes.

| Mode | When | Where the file goes | Where the URL points |
| --- | --- | --- | --- |
| Cloudinary | the same three keys as resumes are set | `<cloud>/<tenantId>/logos/<uuid>` as a public image asset | Cloudinary's `image/upload` URL, cached by the CDN |
| Local disk | keys are empty (the default) | `server/uploads/<tenantId>/logos/<uuid>.<ext>` | `/api/v1/logos/<tenantId>` |
| Seeded | the four demo colleges | `server/seed-assets/logos/` (files in the repo) | `/api/v1/logos/<tenantId>` from the repo file |

A logo is public by design, unlike a resume: it is drawn on the public "already on the platform"
strip, so `GET /api/v1/logos/:tenantId` needs no session. The stored asset keeps the tenant id and a
random file name; nothing is served from a public folder and the URL alone cannot list a college's
files.

Where the logo is drawn: the public landing strip, the platform admin's **Colleges & plans** list,
the TPO dashboard header and its logo row, the top bar of every signed-in role of that college, and
the register form's preview once a logo is chosen. A college with no logo keeps its initials monogram
in all of those places, so the two never look broken next to each other. (A student's own pages carry
the college in the top bar rather than as a separate line on the profile.) The seed ships logos for
four of the five demo colleges and deliberately leaves **Rander Polytechnic** without one, so the
fallback is visible on a fresh install.

`GET /api/health` reports the mode under `logos.mode`. Uploads, replacements and deletes are written
to the audit log as `college.logo.uploaded`, `college.logo.replaced` and `college.logo.deleted`.

**Not built: finding a college by its logo.** There is no reverse-image search, no logo matching and
no "upload this logo and we will tell you which college it is". The logo is display only.

### Profile photos: one face per person, initials as the fallback

Every role has a photo. A student, TPO, recruiter, mentor or platform admin opens their profile page
and uses the **Profile photo** control: pick an image, see it in the avatar, save, replace or remove.
The browser centre-crops the picture to a square and re-encodes it at 512x512 JPEG before sending, so
a wide or tall photo is cut rather than stretched and the stored file stays small.

| Mode | When | Where it is stored | What the browser loads |
|---|---|---|---|
| Cloudinary | the three resume keys are set | `<cloud>/<tenantId>/photos/<uuid>`, public image asset | `/api/v1/photos/<userId>` (bytes streamed by the server) |
| Local disk | keys are empty (the default) | `server/uploads/<tenantId>/photos/<uuid>.<ext>` | `/api/v1/photos/<userId>` |
| Seeded | the three demo students and one mentor | `server/seed-assets/photos/` (files in the repo) | `/api/v1/photos/<userId>` from the repo file |

Accepted types are PNG, JPEG and WebP up to 1 MB, checked by magic number on the server as well as by
`Content-Type`. `GET /api/v1/photos/:userId` needs no session, for the same reason the logo route does
not: an `<img>` cannot send a bearer token, and a face is drawn to other people by design. The response
never names the store, and a Cloudinary copy is read server-side and streamed rather than redirected to,
so no cloud name reaches the client. The API returns only `photoUrl` (its own path plus a cache-busting
stamp), never the provider, public id or folder. Uploads, replacements and deletes are written to the
audit log as `user.photo.uploaded`, `user.photo.replaced` and `user.photo.deleted`.

Where a photo is drawn: the header avatar (desktop chip and the phone greeting), the pipeline candidate
cards and stage drawer, the TPO student list, the marksheet verification queue, recruiter applicants,
the mentor cards on the student and public pages, and the placement-cell block on the TPO dashboard.
`app-avatar` is the single component behind all of them: photo when there is one, initials when there is
not, and initials again if the image fails to load, always in the same sized box.

**Not built: photo approval.** A photo is shown as soon as its owner saves it; there is no TPO review
queue for profile pictures, and no cropping or zoom control beyond the automatic centre crop.

### Files cached on the device (24 hours)

The college logo, profile photos and resume PDFs are cached in the browser's **IndexedDB** on the
user's own device, not kept in the project folder or a static folder. `client/src/app/core/asset-cache.service.ts`
owns the store (`cpp-assets`), `app-avatar` and `CachedImageDirective` read through it, and the resume
button on the profile, student list and applicant list opens the cached PDF when it has one.

| Rule | How it works |
| --- | --- |
| Sign out and come straight back | The cache is not cleared on sign out, so the same device opens instantly. |
| Not opened for 24 hours | Every entry carries `cachedAt`; on app start anything older than 24 hours is deleted and fetched again. |
| Back after 24-25 hours | The 24-hour sweep runs first, the entries are gone, and the files come from the server. |
| A newer photo or logo exists | The key includes the version stamp from `photoUrl`/`logoUrl`. Entries with an older stamp are deleted before anything is read, and nothing is drawn from the remote path while the fresh copy loads, so the old picture never flashes. |
| Photo uploaded or removed, resume saved or deleted | Write-through: the cache is updated or cleared in the same action. |
| Corrupt or missing bytes | The entry is dropped and refetched; the avatar shows initials, never a broken image. |
| Offline, or the endpoint answers 500 | Initials and placeholders hold the space, the page still renders, and the next open retries. |
| IndexedDB unavailable (private mode, quota, blocked) | Every read goes to the network; the cache is simply skipped. |

Entries are keyed by the signed-in user (`<userId>|<kind>|<owner>@<stamp>`), so two accounts on one
device never read each other's files.

**Caveat, by design:** a cached resume PDF is readable by anyone who can use that browser profile, so
on a shared computer the next person could open it from the cache. That is the behaviour asked for
(sign-out must not clear the cache); the mitigation is the per-user key plus the 24-hour expiry, not a
lock screen. Do not cache resumes on a shared machine if that matters more than the speed.

## 5. Pointing it at a real MongoDB or Atlas

Create `server/.env` (copy `server/.env.example`; on Windows use `copy server\.env.example server\.env`)
and set the connection string:

```ini
MONGODB_URI=mongodb+srv://user:password@cluster.mongodb.net/campus_placement
MONGO_DB=campus_placement
MONGO_EMBEDDED=false      # fail fast instead of starting an embedded server
APP_URL=https://your-project.vercel.app
```

`MONGO_EMBEDDED=false` is worth setting in production: without it, a typo in the URI silently starts
the embedded database instead of failing. The app logs which mode it used on every start, and
`GET /api/health` reports it too.

**Resume builder: education is a list.** The builder's education section takes as many entries as the
student needs, each with degree, field, institute, start year, end year or "still pursuing", and
grade/CGPA. Entries can be added, removed and reordered, the first row is prefilled from the student's
record, and the preview and the generated PDF print every entry in that order. A master's, a second
bachelor's or a PhD is another row rather than a replacement.

### The motivation card

Every role's dashboard opens with a progress card (`app-motivation`, fed by `GET /api/v1/motivation`):
a ring, a headline that follows the numbers, one line of encouragement, the next reachable milestone,
and the milestones themselves, filled when earned and pale when not.

| Role | Milestones (all counted from the database) |
| --- | --- |
| Student | Profile complete, resume on file, first verified skill, aptitude cleared, first application, first offer |
| Recruiter | First role posted, first candidate, first shortlist unlocked, ten candidates, first hire |
| TPO | First student placed, ten placed, five drives open, marksheet queue clear, 25 verified badges |
| Mentor | Listed on the platform, first session, five sessions, rating 4.5 or better, ten sessions |
| Super admin | First college onboarded, 100 students enrolled, 10 drives posted, 100 applications, five colleges live |

Nothing is invented: if the store has no number for a milestone, that milestone is not on the card.
The card is on the dashboard only, not on the admin platform page.

## 6. Pages

Login (college selector, four demo views, and a Register link), then per role:

| Role | Pages |
| --- | --- |
| Super Admin | Platform dashboard, Colleges & plans (onboard, suspend, activate a plan), Profile |
| TPO / College Admin | Dashboard with analytics and placement policy, Students, Drives & companies, Verification queue, Pipeline board, Plans & billing, Profile (college details and own account) |
| Student | Dashboard with readiness score, Profile & resume, Skills & assessments, Job board, Applications |
| Recruiter | Dashboard, Drives, Applicants, Pipeline & offers, Profile (company and own account) |
| Mentor | Sessions, Profile (expertise, rate and own account) |
| Public | Register a college, Register as a student |

A college that registers lands on **Plans & billing** first: current plan, trial end date, usage
against each limit, and every tier with its full comparison, with one-click activation.

## 7. API

All routes are under `/api/v1`. Protected routes need `Authorization: Bearer <token>` or the
`cpp_session` HTTP-only cookie. **The tenant always comes from the session, never from the request
body or query string.**

`GET /api/health` sits outside `/api/v1` and is public. It reports states, not settings: `ok`,
`service`, `version`, the database mode (`embedded` or `external`), the resume and logo storage mode
(`local` or `cloudinary`), the notification mode for email, WhatsApp and SMS (`smtp`/`console`,
`meta-cloud`/`console`, `twilio`/`console`) and the upload sweep settings. It never returns the
connection string or database host, the sending address, the SMTP host, or a Cloudinary cloud name.

### Public

| Method | Endpoint | Purpose |
| --- | --- | --- |
| GET | `/public/tenants` | Active colleges for the login selector |
| GET | `/public/colleges` | Active colleges with their logo, for the public strip |
| GET | `/logos/:tenantId` | A college logo (public; 404 when the college has none) |
| GET | `/public/plans` | Plan catalogue |
| POST | `/auth/login` | Email and password sign-in |
| POST | `/auth/demo` | Demo sign-in per role |
| POST | `/auth/register-college` | Register a college (creates the tenant, its TPO and a trial) |
| POST | `/auth/register-student` | Register a student inside a college |
| POST | `/auth/otp/request` | Send a six-digit code (`register`, `reset` or `login`) by email |
| POST | `/auth/otp/verify` | Check a code; a `reset` code returns a one-use `resetToken` |

### Any signed-in user

| Method | Path | What |
| --- | --- | --- |
| GET | `/api/v1/me/email-preferences` | This account's mail switches, read back from the database |
| PATCH | `/api/v1/me/email-preferences` | Change any subset of them |


| Method | Endpoint | Purpose |
| --- | --- | --- |
| GET | `/auth/me` | Session, tenant and subscription |
| PATCH | `/auth/profile` | The account's own name (the email address is fixed) |
| PATCH | `/auth/password` | Change the password: current password checked, at least 8 characters, other sessions signed out |
| POST | `/auth/logout` | End the session |
| GET | `/drives` | Drives, shaped per role (students get eligibility flags) |
| GET | `/files/*` | Tenant-prefixed file path check |

### Super Admin

| Method | Endpoint | Purpose |
| --- | --- | --- |
| GET | `/admin/overview` | Platform totals, colleges, recent audit |
| GET | `/tenants` | Every college with counts and subscription |
| POST | `/tenants` | Provision a college |
| PATCH | `/tenants/:id` | Suspend or reactivate |
| POST | `/tenants/:id/subscription` | Activate a plan (simulated payment) |
| POST | `/admin/reset` | Restore the demo seed in the database |
| GET | `/plans` | Plans and subscriptions |

### Mail

| Method | Path | Who | What |
| --- | --- | --- | --- |
| GET | `/api/v1/mail/status` | TPO, Super Admin | Opens a real SMTP connection, logs in, sends nothing |
| POST | `/api/v1/mail/test` | TPO, Super Admin | Sends one test message and returns the mail server's answer |

### TPO / College Admin

| Method | Endpoint | Purpose |
| --- | --- | --- |
| GET | `/tenant` | Own college, settings and usage |
| PATCH | `/tenants/settings` | Placement rules and branding |
| PATCH | `/college/profile` | The college's own name, city, domain and branding (unique domain, 1 to 3 character short code) |
| POST | `/colleges/me/logo` | Upload or replace the college logo (raw image body) |
| DELETE | `/colleges/me/logo` | Remove the college logo |
| POST | `/tenant/subscription` | Move the college onto a plan |
| GET | `/students`, `/students/:id` | Students with badges and readiness |
| PATCH | `/students/:id` | Verify a student profile |
| GET | `/tpo/skills/pending` | Verification queue |
| PATCH | `/tpo/skills/:id/verify` | Approve or reject a badge |
| GET | `/analytics/overview` | Placement analytics |
| GET | `/analytics/export?format=csv` | Tenant-scoped CSV report |
| GET | `/audit-logs` | Audit trail |
| POST | `/drives`, `PATCH /drives/:id` | Post or close a drive |
| GET | `/drives/:id/applications` | Applicants for a drive |
| PATCH | `/applications/:id/stage` | Move a candidate |
| POST | `/applications/:id/rounds` | Schedule a round or submit a scorecard |

### Student

| Method | Endpoint | Purpose |
| --- | --- | --- |
| GET, PATCH | `/students/me` | Own profile and badges |
| POST | `/students/skills` | Claim a skill or send a credential |
| POST | `/assessments/:skillId/start` | Start a timed assessment |
| POST | `/assessments/:skillId/submit` | Submit answers, graded on the server |
| POST | `/drives/:id/apply` | Apply when every eligibility rule passes |
| GET | `/applications/me` | Own applications, rounds and offers |
| PATCH | `/applications/:id/offer-response` | Accept or decline an offer |

### Recruiter

| Method | Endpoint | Purpose |
| --- | --- | --- |
| GET | `/recruiter/overview` | Own drives and pipeline |
| GET | `/recruiter/profile` | Own company record with credits and verification |
| PATCH | `/recruiter/profile` | Company name and website |
| POST | `/drives` | Post a drive to one or more colleges |
| GET | `/applications` | Applicants across own drives |
| PATCH | `/applications/:id/stage` | Advance or reject a candidate |
| POST | `/applications/:id/rounds` | Schedule or score an interview |

### Mentor

| Method | Endpoint | Purpose |
| --- | --- | --- |
| GET | `/mentors/me` | Own listing, bookings and payout balance |
| PATCH | `/mentor/profile` | Areas of expertise and the per-session rate |
| POST | `/mentors/me/slots` | Add an open slot |

## 8. Data model

Collections are named after the specification's tables. Documents use camelCase fields, so the
specification's `tenant_id` is `tenantId` here; every tenant-owned document carries it.

| Collection | Key fields | Notes |
| --- | --- | --- |
| `tenants` | `id`, `name`, `domain`, `status`, `settings` | `settings` holds the placement policy and branding |
| `users` | `id`, `tenantId`, `role`, `email`, `passwordHash`, `status` | `tenantId` is null for the Super Admin and recruiters |
| `student_profiles` | `id`, `tenantId`, `userId`, `rollNo`, `branch`, `gradYear`, `cgpa`, `backlogs` | 1:1 with a student user |
| `skills` | `id`, `name`, `category` | global taxonomy |
| `student_skills` | `id`, `tenantId`, `studentId`, `skillId`, `score`, `evidenceUrl`, `badgeStatus` | badge lifecycle |
| `companies` | `id`, `name`, `industry`, `website`, `verifiedStatus` | global registry |
| `drives` | `id`, `tenantId`, `companyId`, `roleTitle`, `ctc`, `minCgpa`, `maxBacklogs`, `allowedBranches`, `requiredSkills`, `deadline`, `status` | one record per college |
| `applications` | `id`, `tenantId`, `driveId`, `studentId`, `currentStage`, `offer`, `stageHistory` | unique per (tenant, drive, student) |
| `interview_rounds` | `id`, `tenantId`, `applicationId`, `stageName`, `scheduledAt`, `score`, `feedback`, `result` | rounds and scorecards |
| `audit_logs` | `id`, `tenantId`, `actorUserId`, `action`, `entityType`, `entityId`, `metadata`, `createdAt` | append-only |
| `subscription_plans` | `id`, `name`, `priceYearly`, `maxStudents`, `maxDrives`, `maxAdminUsers`, `features` | global catalogue |
| `tenant_subscriptions` | `id`, `tenantId`, `planId`, `startDate`, `endDate`, `status`, `requestedPlanId` | one per college |

### Indexes

Composite indexes lead with `tenantId` on every tenant-owned collection, which is the rule the
specification sets for row-level multi-tenancy:

```
users               (tenantId, email) unique      users               (tenantId, role)
student_profiles    (tenantId, rollNo) unique     student_profiles    (tenantId, branch)
student_skills      (tenantId, studentId, skillId) unique
student_skills      (tenantId, badgeStatus)
drives              (tenantId, status)            drives              (tenantId, createdAt)
applications        (tenantId, driveId, studentId) unique
applications        (tenantId, currentStage)
interview_rounds    (tenantId, applicationId)
audit_logs          (tenantId, createdAt)
tenants             (domain) unique
tenant_subscriptions (tenantId, status)
```

## 9. How the rules are enforced

**Tenant isolation.** `tenantId` is taken from the session on every request. No endpoint reads it
from a body or a query. Every single-record read checks that the record belongs to the caller's
college before returning it, so a guessed id from another college returns 404 rather than data.
Recruiters are the one global role: they see only drives they created, and the applications on them.

**Roles.** Four roles, checked on the server with a route guard and in Angular with a matching route
guard: `super_admin`, `tpo`, `student`, `recruiter`. A student calling a TPO endpoint gets 403, and a
TPO calling a platform endpoint gets 403.

**Eligibility.** A drive can require minimum CGPA, a maximum number of active backlogs, allowed
branches, a graduation year, mandatory verified skills with a minimum score, an open status and an
unexpired deadline. The offer policy from `settings` is applied too: `maxOffersPerStudent`, and
`allowDreamOfferUpgrade`, where a new drive must pay at least 1.5x the accepted CTC. Every check is
returned with a reason, so the UI can show exactly why a student cannot apply.

**Pipeline.** `applied → shortlisted → aptitude → technical → hr → offer_extended → offer_accepted`,
with `rejected` available from every stage. Illegal jumps are refused with 422. Every stage change,
badge decision, offer response, plan activation, export and registration is written to `audit_logs`.

**Skills.** A badge moves self-claimed → pending → verified or rejected. Verified comes from a timed
three-question assessment graded on the server, or from a TPO approving a credential. The readiness
score is 55% verified-skill coverage, 30% average assessment score and 15% profile completeness.

**Security.** Passwords are hashed with scrypt and a per-user salt. Sessions are opaque random tokens
with an expiry, sent as an HTTP-only cookie and accepted as a bearer token. Login attempts are rate
limited. Upload paths are tenant-prefixed (`/{tenantId}/resumes/...`) and a path from another college
is refused. Responses carry CSP, `X-Content-Type-Options`, `X-Frame-Options` and `Referrer-Policy`.

## 10. Project structure

```
campus-placement-platform/
├── package.json              setup / start / dev scripts
├── README.md
├── client/                   Angular app
│   ├── src/app/core/         models, API client, auth, guards, navigation, theme
│   ├── src/app/pages/        login, register, admin, tpo, student, recruiter
│   ├── src/styles.css        design tokens and components
│   └── angular.json
└── server/                   Express API
    ├── .env.example          connection settings
    ├── src/mongo.js          MongoDB connection, embedded fallback
    ├── src/repo.js           collections, indexes, seeding, write-back
    ├── src/store.js          in-memory working set, sessions, password hashing, audit
    ├── src/seed.js           demo tenants, students, drives, applications, rounds
    ├── src/storage.js        resume and logo uploads (Cloudinary or local disk)
    ├── src/notify.js         Nodemailer mailer, SMS/WhatsApp adapters, health reporting
    ├── src/otp.js            email one-time codes: issue, check, send, test hook
    ├── seed-assets/logos/    the demo colleges' logos, served to the seeded tenants
    ├── src/engines.js        eligibility, readiness, pipeline, analytics, assessments
    ├── src/routes.js         the REST API
    ├── src/index.js          Express app, security headers, static client
    └── src/reset.js          npm run db:reset
```

## 11. Known limits

These are deliberate for a college project, and each one is a single seam to replace later:

- **Data access.** The server loads the collections into memory on start and writes every change back
  to MongoDB before responding. With a few hundred documents that keeps the request handlers simple
  and synchronous; a production build would query MongoDB per request instead.
- **Payments.** Plan activation is simulated. No payment gateway is called.
- **Deployment.** The repo is Vercel-ready: `api/index.js` runs the API as a serverless function,
  `vercel.json` sets the build and output directories and the SPA fallback, and the database comes
  from `MONGODB_URI`. See `DEPLOY.md`. Nothing is deployed from this repo.
- **Files.** Resumes and logos are real uploads (Cloudinary when its keys are set, local disk
  otherwise). A student's skill certificates are still tenant-prefixed paths, not uploads.
- **Exports.** CSV only. The plan comparison mentions PDF; that is not implemented.
- **Sessions.** Held in the server process, so a restart signs everyone out. Fine for a demo, replaced
  by a shared session store in production.
- **Email.** Real mail is sent when the SMTP settings are filled in (Gmail app password works), and
  the console fallback keeps the app usable without them. SMS needs a paid provider. Notification
  mail goes out from a personal Gmail address through Brevo's SMTP relay, so a strict spam filter can
  file it as spam. A real deployment would send from its own domain with SPF and DKIM set up.
- **Logos.** Display only. Nothing reads a logo back: there is no reverse-image search or
  find-the-college-by-logo matching.
- **The hosted demo File.** The no-install version is a static build with no server and no database:
  its data lives in the browser, under one File and one viewer. A visitor who is not signed in to the
  File viewer gets memory only, so a reload starts again from the seed data, and the page says
  "Not saved. Changes last only while this File is open." when that is the case. A signed-in viewer's
  changes are kept for that viewer, split across a few small storage keys. Links that open a role page
  directly (/tpo/students, /admin/tenants and so on) land on the sign-in page, the same way this
  Express app does: the router has a catch-all redirect and every role route is guarded.

## 12. Troubleshooting

| Symptom | Fix |
| --- | --- |
| `EADDRINUSE` on port 3000 | something else is using it: `PORT=3001 npm start` |
| The embedded MongoDB download fails | it needs internet the first time (during `npm run setup`); point `MONGO_URI` at a local or Atlas MongoDB instead |
| Windows: `mongod.exe` will not start, missing DLL | install the Microsoft Visual C++ Redistributable 2015-2022 |
| Windows: the database files are locked or reset | the folder is inside OneDrive or another sync client; move the project to a plain folder |
| Port 3000 blocked by the firewall prompt | allow Node on private networks, or run `set PORT=3001 && npm start` (Command Prompt) / `$env:PORT=3001; npm start` (PowerShell) |
| `MongoServerError: Authentication failed` | the URI in `server/.env` is wrong |
| Data looks stale after a change to the seed | `npm run db:reset` |
| The app loads but API calls fail | check `GET /api/health`; it reports the database mode |


## 13. Notifications (email and SMS)

The API tells people when something happens to them. Email goes through Nodemailer, configured from
`server/.env`; SMS sits behind the same interface and needs a provider account.

| Event | Who is told |
| --- | --- |
| An application moves to a new stage | the student |
| An interview round is scheduled | the student, with the date and time |
| An offer is extended | the student, with the CTC |
| A skill badge is verified or rejected | the student, with the note |
| A student accepts or declines an offer | the recruiter who posted the drive |
| A new drive is posted to a college | every opted-in student of that college, and its placement officer |

Each mail is short plain text: what changed, the drive and company, the new stage or time, and a
link back to the app. There is no HTML template and no marketing styling.

### Configuration

Every mail the app sends - one-time codes, password reset links and all notifications - leaves
through one helper (`server/src/notify.js`, `sendEmail`). It reads five environment variables and
nothing else. No address or password is written in the code.

Brevo (free plan is enough for a demo, 300 mails a day) is the recommended provider. Create an
account, verify a sender address or your domain, then open **SMTP & API -> SMTP**:

```
SMTP_HOST=smtp-relay.brevo.com
SMTP_PORT=587
SMTP_USER=your-brevo-login@example.com      # the SMTP login shown on that page
SMTP_PASS=xsmtpsib-...                      # the SMTP key, not your Brevo password
MAIL_FROM=Campus Placement <no-reply@yourdomain.com>
APP_URL=https://your-app.vercel.app
```

`MAIL_FROM` must be the address or domain you verified in Brevo, otherwise the relay answers
`550 Sender not verified`. Port 587 uses STARTTLS and is the default; port 465 switches to
implicit TLS on its own. Gmail works too: turn on 2-step verification, create an **App password**
under Google Account -> Security -> App passwords, and use that as `SMTP_PASS`.

Where the values live: `server/.env` for the local Node server (loaded at startup, restart after a
change), and the project's **Environment Variables** on Vercel. On Vercel they must be set for all
environments you use, then redeploy, because the values are read at request time.

Optional settings, all with working defaults: `SMTP_SECURE=true|false` (forced by port 465),
`SMTP_REQUIRE_TLS` (on by default for port 587), `SMTP_TIMEOUT_MS` (15000) and
`SMTP_TLS_REJECT_UNAUTHORIZED` - the last one exists only for a local test catcher with a
self-signed certificate and must never be `false` in production.

Nothing crashes when these are missing. The server starts, the app works, and mail reports the
truth instead of pretending: a message that cannot be sent is logged as **not sent** and the API
answer says so.

### Proving delivery works

Three ways, in order of how much they prove:

```
cd server
npm run mail:test -- you@example.com
```

The script prints the settings it is using (password hidden), opens a real connection and logs in,
then sends one message and prints the mail server's answer and the message id. It exits `0` only
when the message was accepted, and `1` with the reason when it was not.

`GET /api/v1/mail/status` (college admin or super admin) opens a real connection and
authenticates without sending anything:

```json
{ "configured": true, "reachable": true, "error": null,
  "config": { "host": "smtp-relay.brevo.com", "port": 587, "secure": false,
              "requireTls": true, "user": "ke***@example.com",
              "from": "Campus Placement <no-reply@yourdomain.com>", "missing": [] } }
```

`POST /api/v1/mail/test` with `{ "to": "you@example.com" }` sends a real test message through the
same helper the app uses and returns `sent`, `messageId`, `serverResponse` and `error`; it answers
`502` when the message did not go out. Every OTP, reset link and notification travels the same
path, so a passing test covers all of them.

### Without configuration

With any of the five variables missing, nothing is delivered. Every attempt is logged as not sent,
with the names of the variables that are still empty, and the message itself is printed to the
server console as a preview that says it was not delivered. The API never reports a success it did
not have: OTP requests answer `503 EMAIL_NOT_CONFIGURED`, the test route answers `502`, and college
registration is rolled back if delivery fails. `GET /api/health` reports the state:

```json
"notifications": {
  "email": { "mode": "console",
             "note": "SMTP is not configured: no email is delivered. Messages are only written to the server console." },
  "sms":   { "mode": "console",
             "note": "SMS needs a provider account (Twilio env vars). Messages are written to the server console instead." }
}
```

Only the mode is reported. The sending address and the SMTP host stay on the server, because this
endpoint answers anyone who opens the URL.

A mail failure never rolls back the action that caused it: the stage change, offer or badge decision
is saved first, then the message is sent. A failed send is logged and written to the audit log as
`notification.email_failed` (or `notification.sms_failed`).

### What each person chooses to receive

Every account carries its own mail switches, on **Profile -> Email notifications** for all five
roles. One master switch, and under it the four kinds of notification:

| Switch | Covers | Default |
| --- | --- | --- |
| Email notifications (master) | everything below | on |
| Application updates | stage change, new application, shortlist, rejection | on |
| Interviews | a round is scheduled, moved or cancelled | on |
| Offers | an offer is extended, accepted or declined | on |
| Security alerts | a temporary password was issued, your password was changed | on |
| Account and college updates | an account is approved or declined, a new drive is posted, a badge decision, a mentor session | on |

Those five cover every mail the app sends as a notification, so nothing falls outside them.

The bell inside the app is not affected: it keeps every notification whatever these say. Only the
email copy stops, and the server log says so (`not sent: "applicationUpdates" is off for this
account`). Two things never obey the switches, because they are how someone gets back into their
account: **one-time codes and password reset links always go**.

The choice is stored on the user row (`emailPrefs`) and written straight to the database, so it
survives a reload, a restart and a second server instance. Mail asks the database for the
recipient's switches before every send.

```
GET   /api/v1/me/email-preferences   -> { preferences, defaults, labels, editable }
PATCH /api/v1/me/email-preferences   { "master": false }  (any subset of the switches)
```

### One-time codes by email (verification, password reset, sign-in)

Three flows can send a six-digit code instead of a link. The code works once and expires in ten
minutes; five wrong tries burn it.

| Purpose | Route pair | Used for |
| --- | --- | --- |
| `register` | `POST /api/v1/auth/otp/request`, `POST /api/v1/auth/otp/verify` | verifying a college's contact address |
| `reset` | same pair, then `POST /api/v1/auth/reset-password` with the returned `resetToken` | a forgotten password without a link |
| `login` | same pair | a sign-in code for a college (`tpo`) or recruiter account |

The four demo logins (`POST /api/v1/auth/demo`) never ask for a code, so the demo views keep working
with nothing configured.

**Codes are sent by real email only.** With the SMTP settings above in place, the mail leaves the
server through your provider; the reply says `"delivery": "email"`. With no SMTP settings the route
answers `503` with code `EMAIL_NOT_CONFIGURED` and the message tells you to fill in `server/.env`:
it never invents a code and never claims a mail went out.

**Where the code goes.** It goes to the address typed on the page at that moment: the registration
form, or the reset form. `SMTP_USER` is only who the mail is sent *from*; nothing is ever sent to a
fixed, configured or fallback address, and the code is never copied to `SMTP_USER` or to an admin
mailbox. The same rule covers notifications: a student is mailed at the address on their own account.

**In the app.** A college registration is not usable until the code is confirmed: the form creates the
account unverified, emails the code to the address typed there, and the page shows the six digit step.
Signing in before that answers `403` with `EMAIL_NOT_VERIFIED` and the sign-in page moves straight to
the code step. If the mail cannot be sent at all, the account is rolled back and nothing is left
behind; an abandoned registration that never confirmed its code is cleared the next time the same
address registers, so it cannot block the address or hold the college name. The sign-in form also has
"Use a code instead" for a college or recruiter account.

Password reset uses the same step: the reset page asks for the email, then shows six
digit boxes with a countdown, a Resend that stays disabled until the countdown ends, and plain-word
errors ("That code is wrong or has expired. Ask for a new one.", and a separate message when the
machine has no SMTP set up). A new code cancels the previous one.

For local development without SMTP, set `NODE_ENV=development` and `OTP_TEST_HOOK=1`. The generated
code is shown in the verification step as a local test code; no email is sent. The hook only works
when `NODE_ENV` is `development` or `test` and must never be enabled in production. For real
registration emails, configure SMTP instead.

The same settings work for any SMTP provider; Gmail is just the one that needs no signup. For
another provider, put its host, port and credentials in the same five variables. Two common
alternatives: Outlook/Microsoft 365 (`smtp.office365.com`, port 587, your mailbox and an app
password) and Brevo (`smtp-relay.brevo.com`, port 587, your login and an SMTP key). Whatever the
provider, `MAIL_FROM` should be an address that provider lets you send as.

SMS uses Twilio when `SMS_PROVIDER=twilio` and `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` and
`TWILIO_FROM` are set. Without them it is disabled and says so in the health endpoint. Sending SMS
costs money per message, which is why it is off by default.

## 13a. Phase-one features

- **CGPA approval.** A student changing their CGPA, or uploading a resume before approval, sets
  `cgpaStatus = pending`. The placement officer works the queue at `GET /api/v1/tpo/cgpa/pending` and
  decides with `PATCH /api/v1/tpo/students/:id/cgpa` (a rejection needs a note). Eligibility has a
  "CGPA approved" check, and a drive's minimum only counts an approved CGPA. Every decision is audited.
- **Recruiter company scoping.** A recruiter only sees their own company's drives and applicants, and
  the server forces a new drive onto their company: naming another company returns 403, and any
  cross-company read returns 404, the same way the tenant checks do.
- **Interview clash detection.** Scheduling a round checks a 60-minute window for the same student and
  for the recruiter's own other interviews. A clash returns 409 with the list; `override: true` saves
  anyway and is audited as `round.scheduled_with_clash`.
- **Question bank.** Each skill has a bank, each attempt draws a random subset, and the attempt stores
  `startedAt` and `expiresAt`. Grading is server-side and the answers never reach the client. Students
  see their attempt history at `GET /api/v1/students/me/attempts`; a failed attempt starts a cooldown.
  The super admin sets the bank size, pass mark, time limit and cooldown at
  `PATCH /api/v1/admin/assessment-settings`.
- **Stage timeline.** `GET /api/v1/applications/:id/timeline` returns one chronological record: stage
  moves with who made them and their role, the rounds booked, and the audited actions.
- **Mentor role and simulated escrow.** Mentors have expertise, a session rate and availability slots.
  A student books a slot, which creates a booking in `HELD` with a simulated payment reference. Both
  sides have a Join action; when both have joined inside the grace window the booking becomes
  `RELEASED` with a 15% platform commission and the mentor's payout balance grows. A session the mentor
  misses becomes `AUTO_REFUNDED`; a late cancellation or a student no-show becomes `FORFEITED`.
  **No money moves anywhere in this project.** A real gateway plugs in at two points: creating the
  payment reference when a booking is held, and issuing the refund or payout on the transitions.
- **WhatsApp reminders** are an adapter only: `WHATSAPP_TOKEN` and `WHATSAPP_PHONE_ID` turn it on, and
  without them the message is written to the server console like email and SMS.

## 14. Forgot password

- The login page has a **Forgot password?** link to `/reset-password`.
- `POST /api/v1/auth/forgot-password` always returns the same generic answer, whether or not the
  address exists, so it cannot be used to discover accounts. It is rate limited per address
  (3 per 15 minutes) and per IP (10 per 15 minutes).
- The token is 32 random bytes, stored only as a SHA-256 hash, single use, and expires in 30 minutes.
  Resetting a password marks every other outstanding link for that account as used and destroys all
  of that user's sessions.
- The same email address can exist at two colleges. A reset request with a `tenantId` resolves only
  that college's account; without one, each matching account gets its own mail, and the response
  still says nothing about how many accounts matched. Sign-in works the same way: every account with
  that address is a candidate and the password decides which one is signing in.
- With SMTP unconfigured the mail is printed to the console, and the page says the link was printed
  on the server instead of claiming an email was sent.

## 14a. Recruiter entry path

A recruiter is not tied to one college. They sign up once and ask the colleges they want to hire from; each college approves them separately.

1. Open `/register` and pick **Register as a recruiter**. Enter the company name, website, your name, work email and a password.
2. Instead of a college code, search the live college list by name or city and tick every college you want to hire from (up to 10).
3. Each ticked college's placement officer sees the request under **Recruiters** in their sidebar and approves or rejects it with a reason. Both decisions are written to the audit log and emailed to the recruiter.
4. The recruiter's **Hiring desk** lists each college with its status. Until a college approves, drives cannot be posted there: `POST /drives` returns 403 naming the colleges that have not approved. A drive is still forced to the recruiter's own company.
5. A recruiter can ask for another college later with `POST /recruiter/colleges`; the same approval applies.

Endpoints: `GET /public/colleges`, `POST /auth/register-recruiter`, `GET /recruiter/colleges`, `POST /recruiter/colleges`, `GET /tpo/recruiters`, `POST /tpo/recruiters/:linkId/approve`, `POST /tpo/recruiters/:linkId/reject`. Rows live in the `recruiter_links` collection, one document per recruiter and college pair, unique on `(userId, tenantId)`.

The seed ships one recruiter still waiting on two colleges (Brightline Retail), so the approval queue has something in it on a fresh install.

## 14b. Question bank and why a paper never repeats

`server/src/question-bank.js` holds 250 questions: 25 per skill across ten skills, mixed difficulty. It is merged into the older bank at startup, giving about 28 to 31 questions per skill.

Every attempt draws fresh:

- the whole bank is shuffled with Fisher-Yates (an unbiased shuffle, not a random sort comparator);
- the questions from that student's previous paper for the same skill are skipped when the bank has enough left, so the next paper is different;
- each question's options are shuffled as well, and the correct answer is remapped to the position the student saw;
- only the prompt and the displayed options are sent to the browser. The answer key stays on the server, grading happens against the issued paper, and the timer, pass mark and cool-off are unchanged.

`db.lastPicks` remembers the last paper per student and skill. It is in-memory only, like the assessment sessions.

## 14c. The aptitude gate

A drive carries `requiresAptitude` (set when the drive is posted, default on).

- **On:** Shortlisted can only move to the aptitude stage, not straight to technical. Leaving the aptitude stage needs a passed attempt, or a verified badge, for the drive's first required skill. Otherwise `PATCH /applications/:id/stage` returns 422 with the skill name and pass mark, and says whether the student never attempted it or attempted and scored too low. There is no override.
- **Off:** the aptitude stage is skipped entirely. Shortlisted goes straight to technical, no test is offered to the student, and no gate applies. The stage does not appear in the candidate's next stages.
- **Changing the flag:** `PATCH /drives/:id/aptitude` only works while no candidate has reached the aptitude stage (or beyond) on that drive; otherwise it returns 409, so a drive cannot be broken halfway.
- Attempts are capped at `maxAttempts` (default 3) in the assessment settings; a pass lifts the cap. The student's applications page shows the test, the pass mark, attempts used, best score and a link to start it.

## 14d. The public landing page

`/` is now a public landing page. It is the first thing a visitor sees, and a
signed-in user never sees it: `landingGuard` sends them to their own home, the
same way the old `/` redirect did.

- Route: `client/src/app/pages/landing/` (lazy chunk, ~10 kB). `**` now falls
  back to `/` instead of `/login`.
- Hero: a Three.js scene in `client/src/app/core/hero3d.ts`. Five candidate
  cards on a hairline shelf, drawn with three draw calls (one merged
  `LineSegments` for the outlines and their text lines, one `InstancedMesh` for
  the fills, one line for the shelf). No textures, no models, no post-processing.
- Scroll: the camera and the shelf move only while scroll progress eases toward
  its target. There is no idle loop; the requestAnimationFrame loop stops as
  soon as it settles, and it is paused while the canvas is off screen
  (IntersectionObserver) or the tab is hidden.
- Three.js is imported dynamically inside the landing component, so it lands in
  its own lazy chunk (472 kB raw / ~120 kB gzipped) and the headline paints
  before it loads. The initial bundle is unchanged at ~344 kB.
- Fallbacks, all of which end on the same static SVG composition:
  `prefers-reduced-motion: reduce`, no WebGL context, or a weak device
  (`navigator.hardwareConcurrency <= 2`, `deviceMemory <= 2`, or
  `connection.saveData`). The pixel ratio is capped at 2.
- Sections reveal once, the first time they come into view. Anchor links and the
  whole page use `scroll-behavior: smooth`, which drops to `auto` under reduced
  motion.
- The hosted demo opens on the same page. Its hero is drawn with the 2D canvas
  instead of Three.js (the File build has no bundler for npm packages), and it
  responds to scroll only if the frame scrolls, which the File frame does not do
  today, so in the demo the shelf is drawn once.

## 14e. Small confirmations (micro-interactions)

The little answers a click gets, all in `client/src/app/core/micro.ts`. Every one is a class
toggle or an overlay on the element that was clicked, so Angular's own nodes are never moved or
rebuilt, and every animation runs 150 to 320 ms on an ease-out curve. All three functions return
without doing anything under `prefers-reduced-motion: reduce`.

- `morphAction(button, label, ms)` — a button's own label becomes the result, then comes back.
  The width is locked first, so a longer word cannot resize the button. It runs when a call
  succeeds: Apply becomes **Applied** on the student job board; a pipeline stage button becomes
  the stage the candidate actually reached, on both the TPO and recruiter boards; **Approve**
  becomes **Approved** and **Send rejection** becomes **Declined** in the recruiter queue; **Get
  report** and **NAAC report** become **Downloaded**, as does **Download resumes ZIP**.
- `pop(element)` — one small bump on a count that moved. Used on the pipeline stage counts in the
  top bar, which are the only counts in the app's chrome.
- `flipIcon(element)` — the theme toggle's icon turns over as the theme changes.
- The placement policy checkbox (`Allow a dream-offer upgrade…`) is drawn as a switch: a pill
  track with a knob that slides. It is still an `<input type="checkbox">` with the same
  `ngModel` binding, so nothing about how the setting is saved changed. The switch style is
  scoped to that row (`.switchline`); filter checkboxes elsewhere stay checkboxes.

## 15. Uploads: where the files live, and how long they stay

A resume, a marksheet, a college logo and a profile photo are the only things the app stores as files.
All four go through `server/src/storage.js` and land in **`server/.uploads/`**, which `.gitignore`
covers, so an uploaded file can never be committed to the repository. Older builds wrote to `server/uploads/`; on
startup anything left there is moved into the new folder, so a demo resume uploaded earlier still opens.

```
server/.uploads/<collegeId>/resumes/<uuid>.pdf
server/.uploads/<collegeId>/marksheets/<uuid>.pdf
server/.uploads/<collegeId>/logos/<uuid>.png
server/.uploads/<collegeId>/photos/<uuid>.<ext>
```

**They are kept until the student or college replaces or deletes them.** Deleting old uploads is opt-in:
with `UPLOAD_CLEANUP=on`, `server/src/cleanup.js` sweeps once at startup and
then every hour: an upload older than the window is removed from disk and the record that pointed at it
is cleared in the same pass, so the app never offers a download for a file that is gone. A student whose
marksheet expires goes back to `not_submitted` and can upload again.

Three settings in `server/.env`, all optional:

| Key | Default | What it does |
| --- | --- | --- |
| `UPLOAD_TTL_HOURS` | `24` | Only used when the sweep is on: how long an upload stays before it is deleted. |
| `UPLOAD_CLEANUP` | `off` | `on` enables the sweep, which deletes uploads older than the TTL. |
| `UPLOAD_DIR` | `server/.uploads` | Stores the files somewhere else, such as a mounted volume. |

Seeded demo files are exempt: the resume that ships with the demo data carries `seeded: true` and is
never deleted, so the recruiter resume bundle keeps working. `/api/health` reports the current
`uploads` settings under the `uploads` key.

The sweep belongs to the plain Node server, which stays running. On Vercel (`api/index.js`) there is
no long-running process to run it, and a serverless filesystem is not a place to keep files anyway.

## 16. Notifications, announcements and the seven fixes

### The bell
Every signed-in role has a bell in the top bar with an unread count. It opens a panel of the newest
50 notifications; opening one marks it read and follows its link.

Reading and clearing are separate. **Mark all read** only marks: every row stays where it is, with
its dot gone. Clearing removes a notification for good, one at a time from the small `x` on the row,
or all at once from **Clear all** in the header, which asks first ("Clear all 3 notifications?") so a
stray tap cannot wipe the list. The `x` sits at 70% strength on a row and comes fully forward on
hover or keyboard focus, and it is always visible at 36px on a phone, where there is no hover. Both
actions answer with the fresh unread count, so the badge moves without a reload, and the removal is
written to the store: a reload does not bring anything back. With nothing left the panel says
"No notifications" instead of showing an empty box.

`DELETE /api/v1/notifications/:id` removes one; `DELETE /api/v1/notifications` removes all of the
caller's own. Neither touches anyone else's list.

A notification is written when something happens to the person:

| Event | Who is told |
| --- | --- |
| A drive is posted to a college | every student of that college, and its placement officer |
| An application moves to a new stage | the student |
| An interview round is scheduled | the student |
| A candidate accepts or declines an offer | the recruiter who posted the drive |
| A skill badge is verified or rejected | the student |
| A recruiter asks to hire at a college | that college's officer |
| A new application arrives | the recruiter, and the college's officer |
| A mentor session is booked or cancelled | both sides |
| A session is rated | the mentor |
| A company is verified or rejected | its recruiters |
| An announcement is published | its audience (see below) |

`GET /api/v1/notifications` returns the caller's own rows and the unread count;
`POST /api/v1/notifications/read` marks the given ids read, or every one when no ids are sent. Rows
live in the `notifications` collection, so they survive a restart.

### Announcements reach people
- **Platform:** the super admin publishes from `/admin/platform`. The text is written into every
  active account's bell as well as kept in the platform list, and the card reports how many accounts
  received it.
- **College:** a placement cell has its own composer on the TPO dashboard (**Announce to your
  students**), which writes only to its own students and reports the count.
- **Reading:** `GET /api/v1/announcements` returns the platform announcements plus the caller's own
  college ones; `GET /api/v1/tpo/announcements` returns the college's own.

### A code for student, recruiter and mentor signups
College registration has always waited for an emailed six-digit code. A student, recruiter or mentor
signup now does the same: the account is created unverified, the code goes to the address on the form,
and the page shows the six boxes. Signing in before the code is confirmed answers `403
EMAIL_NOT_VERIFIED` and moves to the code step.

**With no SMTP settings the step is skipped** and the account is usable immediately, the same way
notifications fall back to the console: a machine with no mailbox must never block a registration.
The server logs one line saying so. `OTP_TEST_HOOK=1` in development still returns the code to the
page so the flow can be walked without a mailbox.

### The college enrols its own students
`/tpo/students` → **Add students**.

- **One student:** name, roll number, branch, graduating year, CGPA, backlogs, email and an optional
  starting password (one is generated when it is left empty, and shown once). The CGPA the officer
  types is stored as **approved**, because the officer is the one who checks it, so the student can
  apply to drives straight away.
- **A CSV:** columns `name, rollNo, branch, gradYear, cgpa, backlogs, email, password` (password
  optional), up to 500 rows, with a **Template** button that downloads a header and an example row.
  Every row is checked on its own and reported by its line number, so one bad line never stops the
  rest; a refused line says exactly what is wrong with it.
- Both go through the same checks as self-registration: roll number unique inside the college, email
  unique inside the college, and the plan's student limit.

Endpoints: `POST /api/v1/tpo/students`, `POST /api/v1/tpo/students/bulk`. Both are scoped to the
caller's own college; nothing in the body can pick another one.

### The student job board can be searched
`/student/drives` has a filter bar: a search over company and role, a category select built from the
open drives, a package filter (6, 10 or 15 LPA and above), and **Eligible only**. They combine, the
count reads "3 of 9 open drives", and **Clear filters** resets all four in one click.

### Withdrawing an application
A student can take themselves out of a drive from `/student/applications` while the application is at
Applied, Shortlisted, Aptitude, Technical or HR. It takes two clicks (Withdraw, then Confirm
withdraw). The row stays in the college's pipeline, labelled **Withdrawn by student**, with the stage
it left and the date in the history; the recruiter and the placement cell both get a notification.
An application at Offer extended says to decline the offer instead, and an accepted offer cannot be
withdrawn. `POST /api/v1/applications/:id/withdraw`.

### Company verification
`/admin/platform` has a **Company verification** card: every company, pending first, with its
industry, drives, recruiter, and Verify or Reject. A decision is audited and the company's recruiters
are notified. `GET /api/v1/admin/companies`, `POST /api/v1/admin/companies/:id/verify`.

### Mentor sessions: who is coming, and how it went
- **The mentor sees the student.** "View student" on a booked session opens the student's college, roll
  number, branch, graduating year, CGPA, backlogs, readiness, verified skills and a link to the resume
  PDF. Only for a student that mentor holds a booking with; anyone else gets 404.
  `GET /api/v1/mentors/bookings/:id/student`.
- **The student rates the session.** Once a session is RELEASED the student rates it 1 to 5 with an
  optional line, once per session. The rating is stored on the booking and averaged onto the mentor,
  so every mentor card shows it. `POST /api/v1/mentors/bookings/:id/rate`.

### Payment slips
- **Every successful payment leaves a slip.** A mentor session, a recruiter credit pack and a college
  plan activation each write a row to `payments` and return it with their own response, so the page that
  took the money can show a **Payment successful** card with **Download slip** on the spot. The amount
  comes from the booking, pack or plan on the server, never from the request body.
- **The Payments card** at the bottom of the mentor, credits and plan pages lists the caller's own paid
  rows newest first, with the running total and a **Download slip** per row, so an older slip is never
  lost. A payment just made joins the list at once. `GET /api/v1/payments`.
- **The slip is built from the stored payment.** `GET /api/v1/payments/:id/receipt` returns the receipt
  body for one of the caller's own payments and 404 for anyone else's id: platform and college name,
  what was paid for, the amount and the amount in words (Indian grouping), the paid-on time in IST, the
  payment id and the order id, the payer's name and email, the method, and the footer "This is a computer
  generated receipt".
- **The PDF is drawn client-side** with jsPDF from that body and saved as `receipt-<paymentId>.pdf`.
  Nothing on the slip is recomputed from the client's numbers.
- **Simulated until the gateway is wired.** With no Razorpay keys configured the method reads
  "Simulated payment (test mode)" and the payment id is `SIM-PAY-<id>`. Once the keys are in, the same
  rows carry the gateway's payment and order ids and nothing else changes.

## 17. Waiting states: the boot screen, the loader, skeletons, spinners

Nothing in the app shows a blank page while it waits, and nothing flickers when the wait is short.

- **Boot screen.** `client/src/index.html` draws the brand mark (three steps rising to a graduation cap)
  inline, with its own CSS, so the very first paint is the mark rather than white. Angular replaces it
  when the app mounts. A small inline script applies the saved theme before paint.
- **Page loader.** `app-brand-loader` (full screen, on the canvas colour, with the mark, the wordmark and
  a progress bar) is shown while a route's code and its first data arrive. `LoadingService` decides when:
  it never shows for a wait under 180ms, and once shown it stays at least 420ms.
- **Skeletons.** `app-skeleton` with `kind` = `rows | table | cards | dashboard | lines` draws the shape
  of the content, sized like the real thing, so the layout does not jump. Used on the student dashboard,
  the student job board, My applications, the recruiter pipeline table and the notification panel.
  `prefers-reduced-motion` turns the shimmer off.
- **Button spinners.** `[appBusy]="busy()"` adds a spinner inside the button, disables it and sets
  `aria-busy`. Used on sign in, register, save profile, resume upload, book a mentor slot, activate plan,
  unlock shortlist and clear-all notifications.

## 18. Reaching the profile page

Desktop: the name chip beside the theme button opens the role's profile page. Phone: that chip is hidden,
so the header block (avatar + "Hello, <name>") is the link, and the phone menu carries a Profile row above
Assistant. The header block is 44px tall so it is a comfortable touch target.

## 19. The product mark

The mark is three steps climbing to a graduation cap: three rounded bars, the left one faint, the right
one full, and a cap above them. It is drawn once, in `client/src/app/core/brand-mark.component.ts`
(`<app-brand-mark [size]="32" />`), in `currentColor`, so it takes the accent of the theme it is in.

Where it appears: the app header (before the "Campus Placement" wordmark), the login screen, the register
screen, the login aside panel, the boot screen in `index.html`, the page loader, the payment receipt PDF
header, and `public/favicon.svg` for the browser tab.

The college's own logo is not replaced. It comes from the tenant's uploaded logo and, in the header, sits
at 16px in the tenant line beside the college name.

## 20. Login in dark mode, and the theme script

The login card is a white glass surface in both themes, so everything written on it stays dark ink even
when the app is in dark mode: the card's text, its inputs, its selects and its placeholders are pinned to
the light-surface colours. Before this, a typed email address was near-white on white.

The theme is read before the first paint so a dark-mode reload does not flash white. That script lives in
`client/public/theme-boot.js`, not inline in `index.html`, because the server sends
`script-src 'self'` and the browser refuses inline scripts under that policy.

## 21. A count is shown only once its list has resolved

A number and an empty state are answers, so neither is shown while its list is still loading:

- counters (`.chip-wait`) hold a small shimmer bar instead of `0`: student job board, My applications,
  recruiter and TPO pipeline, TPO student list, pending recruiters;
- empty states (`No candidates in this stage`, `No student matches those filters`) are replaced by
  `app-skeleton` rows or lines until the request resolves.

Each list owns a `loading` signal that starts `true` and is cleared in both the success and the error
branch of its request.

## 22. Password reset

Two ways in, both ending at the same step:

- **The mailed link.** `POST /auth/forgot-password` mails `.../reset-password?token=<token>`. The page
  checks that token with `GET /auth/reset-password` and, when it is valid, goes straight to "set a new
  password". An expired or already-used link says so and offers a new one.
- **A six-digit code.** Starting from the reset page, the address gets a code, the code answers with a
  one-use `resetToken`, and that token sets the password.

Auth reads and writes the `users` row in MongoDB, not only the process's working copy: a serverless host
runs several instances and each holds the data from its own cold start, so a password changed by one
instance has to be visible to the instance that answers the next sign-in. `POST /auth/reset-password`
writes the hash with `updateOne`, and `POST /auth/login` reads the account rows for that email first.

## 23. Temporary password (placement cell to student)

When a student cannot sign in, the placement cell can hand them a password that lives for five minutes.

- **Where:** every row in the placement cell's Students list has a "Temp password" action.
- **What it gives:** a random readable password, shown once in a panel with a copy button and a countdown.
  Only a scrypt hash is stored, in the `temp_passwords` collection.
- **Life:** it works once, and dies on first successful sign-in or at five minutes, whichever comes first.
  Asking again replaces the previous one. A dead password says so plainly.
- **The gate:** the session it creates can reach `/set-password` and nothing else; every other API answers
  403 `PASSWORD_SET_REQUIRED` until the student saves their own password. Then the account is normal and
  the temporary password stops working.
- **Audit:** `student.temp_password`, `auth.temp_password_used` and `auth.password_set` rows record who
  generated it, for which account, when, and whether it was used.

## 24. Support and complaints: one thread, and the student has the last word

Every role has a Support page. Raising a request creates a ticket with a conversation on it, and
the conversation is the ticket: the first message is the description, every answer after it is a
message in the same thread, in time order, saved on the ticket row so a reload shows the same
thread.

**Where a ticket goes** is decided by its category, not by who raised it:

| Category group | Worked by |
| --- | --- |
| account, roll number, email, eligibility, college data, fees | that college's placement cell **and** the platform |
| a complaint about a recruiter, a mentor, a college, a payment, a technical problem | the platform only |

The person a complaint is about never sees it: the ticket answers `404` to them exactly as if it
did not exist. A college placement officer sees only its own college's college-requests.

**Who may raise one.** Students, recruiters, mentors and placement officers. The platform
administrator does not raise support requests - it answers them - so the "New request" button is not
shown on the admin's Support page.

**The lifecycle.** A ticket is never closed by staff alone:

```
open ──staff replies──▶ in_progress ──staff closes──▶ awaiting_student
  ▲                                                        │
  └──────── student says "still not solved" ───────────────┘
                                                           │
                                    student confirms ──────▶ resolved (final)
```

- **Close** on the staff side (the "Close and ask <name> to confirm" button) moves the ticket to
  `awaiting_student` and asks the person who raised it. It does not close it.
- The raiser sees the thread with a prompt: **Yes, it is solved** (`POST /tickets/:id/confirm`) or
  **No, still a problem** (`POST /tickets/:id/reopen`). Whatever they type is added to the thread.
- Confirming makes it `resolved` for good. Sending it back returns it to `open`, in front of whoever
  was answering it.
- A reply from the raiser while a close is waiting also sends it back: it is not fixed.

**Telling people.** Every step writes a bell notification to the other side and emails it through the
same mailer as everything else, under the **Account and college updates** switch: a new request, a
reply, a close asking for confirmation, a confirmation, and a send-back. Turning that switch off
stops the email and leaves the bell working.

**API**

| Method | Path | Who | What |
| --- | --- | --- | --- |
| GET | `/api/v1/tickets` | any signed-in user | the tickets that person may see, with counts |
| POST | `/api/v1/tickets` | any signed-in user except the platform admin | raise one |
| GET | `/api/v1/tickets/:id` | anyone who may see it | the thread, and what this viewer may do |
| POST | `/api/v1/tickets/:id/reply` | anyone who may see it | add a message |
| PATCH | `/api/v1/tickets/:id/status` | placement cell / platform | `open`, `in_progress`, or close (becomes `awaiting_student`) |
| POST | `/api/v1/tickets/:id/confirm` | the raiser | it is solved: `resolved` |
| POST | `/api/v1/tickets/:id/reopen` | the raiser | not solved: back to `open` |

