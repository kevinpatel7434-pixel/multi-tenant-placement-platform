# Changelog

One entry per pass. Newest first. Each entry says what changed in the app and what changed in the docs.

## 2027-01-02 (temporary password from the placement cell)

App
- **A student who cannot get in can be helped from the college side.** Every row in the placement cell's
  Students list carries a "Temp password" action. It makes a random, readable password (for example
  `gygr-frmd-hkp3`), shows it once in a panel with a copy button and a live countdown, and never stores
  the plaintext: only a scrypt hash reaches the database.
- **Five minutes, one use.** The password is accepted once and dies on first successful sign-in or when
  the five minutes run out, whichever comes first. Asking again replaces the previous one. A password that
  is real but dead answers "That temporary password has expired or was already used. Ask your college for
  a new one." instead of the generic wrong-password line.
- **The temporary password opens one screen and nothing else.** The session it creates is gated: every
  other API answers 403 `PASSWORD_SET_REQUIRED` until a new password is saved, and the app sends that
  session to `/set-password`. After saving, the account is normal and the temporary password is dead.
- **Recorded.** Each generation writes an audit row (`student.temp_password`) with who generated it, for
  which student, and when; use and the later password change are audited too.
- The rows live in a `temp_passwords` collection and are read and burned in MongoDB, so a generation made
  on one serverless instance is honoured by any other.

Docs
- README section 23 documents the flow, its five-minute life and the gate.
- This entry.

## 2027-01-02 (password reset: the mailed link works, and the new password sticks on a hosted server)

App
- **The mailed reset link now sets a password.** `/reset-password?token=...` used to render the "enter your
  email" step and ignore the token in the URL, so a link from the reset mail could not do what it said.
  The page now checks the token with `GET /auth/reset-password`, goes straight to the new-password step,
  and says plainly when a link has expired or was already used. The six-digit code route still works for
  anyone who starts from the page.
- **A password change is written to the database row, and sign-in reads it from there.** On a serverless
  host every instance keeps its own copy of the data from its cold start, so a reset handled by one
  instance could be invisible to the instance that answered the next sign-in: the new password was
  rejected as wrong. `POST /auth/reset-password` now updates the `users` row in MongoDB directly, and
  `POST /auth/login` reads the account rows from MongoDB before comparing, refreshing its own copy.
- The reset page carries the product mark in its header, like the login and register pages.

Docs
- README section 22 records the reset flow and why auth reads the database.
- This entry.

## 2027-01-02 (no zero before the answer arrives)

App
- **Counters wait for their list.** A count that has not loaded yet now shows a small shimmer bar
  (`.chip-wait`) instead of `0`. A zero is a real answer, and showing one mid-load reads as "there are
  no drives" rather than "still loading". Gated: the student job board ("open drives", both chips), My
  applications ("applications"), the recruiter pipeline ("candidates", the per-stage counts and
  "Select all filtered"), the TPO pipeline, the TPO student list ("students") and the pending recruiters
  count.
- **Empty states wait too.** The recruiter and TPO pipeline columns and the TPO student table and the
  recruiter applicant table showed "No candidates in this stage" / "No student matches those filters"
  while the request was still out. They now show skeleton lines or rows until the data lands.

Docs
- README section 21 records the rule: a count or an empty state is only shown once its list has resolved.
- This entry.

## 2027-01-02 (login in dark mode, and the theme script under CSP)

App
- **The login card keeps dark ink in dark mode.** The card is a white glass surface in both themes, but
  its text took the dark theme's near-white ink, so a typed email address was invisible on the white
  field. The card's own ink, its inputs and its placeholders are now pinned to the light-surface colours.
- **The pre-paint theme script is an external file.** It was inline in `index.html`, and the app's
  Content-Security-Policy allows `script-src 'self'` only, so the browser refused it and a dark-mode
  reload could still flash white before Angular started. It now lives in `public/theme-boot.js`.

Docs
- README section 20 records both.
- This entry.

## 2027-01-02 (the product mark, option A)

App
- **A real mark.** `app-brand-mark` draws the chosen direction: three steps climbing to a graduation cap,
  in `currentColor` so it takes the accent of whichever theme it sits in. One component, used at every
  size the product needs it.
- **Where it now appears:** the app header (leading the "Campus Placement" wordmark), the login screen,
  the register screen and the login aside panel, the boot screen, the page loader, and the payment
  receipt header (drawn into the PDF with jsPDF, beside the platform name).
- **Favicon.** `public/favicon.svg` carries the same mark, linked ahead of the old `.ico` so a browser
  tab shows it.
- **The college's own logo is untouched.** It still comes from the tenant's upload; in the header it now
  sits at 16px in the tenant line beside the college name, so the product mark and the college's mark do
  not compete for the same slot.

Docs
- README section 19 lists every place the mark appears and where the college logo stays.
- This entry.

## 2027-01-02 (phone: the profile page is reachable)

App
- **Profile from the phone header.** The avatar and "Hello, <name>" in the phone header were plain text:
  the only link to a profile page was the name chip beside the theme button, and that chip is hidden
  below 860px, so on a phone there was no way into the profile at all. The header block is now a link to
  the role's profile page (`/student/profile`, `/tpo/profile`, `/recruiter/profile`, `/mentor/profile`,
  `/admin/profile`), 44px tall, with a small arrow so it reads as tappable.
- **Profile row in the drawer.** The phone menu now carries a Profile row above Assistant, for anyone who
  looks for it there instead of in the header.

Docs
- README section 18 records where the profile page is reached from, on desktop and on a phone.
- This entry.

## 2027-01-02 (waiting states: loader, skeletons, button spinners)

App
- **A boot screen from the first paint.** `index.html` carries the brand mark inline (three steps rising
  to a graduation cap, in the app's colours) with its own CSS, so a reload shows the mark instead of a
  blank page before any script runs. Angular replaces it the moment the app mounts. The saved theme is
  read in a tiny inline script before paint, so a dark-mode reload no longer flashes white.
- **A page loader for route changes.** `app-brand-loader` is a full-screen overlay on the page background
  (not a white flash) with the same mark, the wordmark, a status line and a thin progress bar. It is up
  while the next page's code and its first data arrive, and it waits 180ms before appearing so a fast
  page never blinks, then stays at least 420ms so it never flashes for a frame.
- **Skeletons instead of blank space.** `app-skeleton` draws the shape of what is coming, in five kinds
  (rows, table, cards, dashboard, lines). Wired into the student dashboard, the student job board, My
  applications, the recruiter pipeline table and the notification panel: the real layout appears in
  place, with no jump when the data lands. Shimmer in light and dark; with `prefers-reduced-motion` the
  blocks sit still.
- **Button spinners.** A small `[appBusy]` directive puts a spinner inside the button, disables it and
  sets `aria-busy` while its request is out, so a second click cannot send the same thing twice. On
  Sign in, the four register buttons, Save profile, the resume upload buttons, Book a mentor slot,
  Activate plan, Unlock shortlist and Clear all notifications.

Docs
- README section 17 documents the three waiting states and the two timing rules.
- This entry.

## 2027-01-02 (payment slips)

App
- **A slip after every successful payment.** The mentor booking, recruiter credit and college plan
  pages now show a green **Payment successful** card as soon as the payment goes through, with the
  title, the amount, the paid-on time and a **Download slip** button. On a phone the button takes the
  full width under the text.
- **A Payments card** sits at the bottom of those three pages: every paid row on the account, newest
  first, with the count and total, the amount, the time and a **Download slip** per row. The payment
  just made joins the list immediately instead of waiting for a reload. With nothing paid yet it says
  so in one line.
- **The slip itself** is an A4 PDF drawn with jsPDF from the server's receipt body: accent bar, platform
  name, college name when there is one, "PAYMENT RECEIPT" and the payment id, the amount with the amount
  in words under it, then Paid for, Details, Paid on (IST), Payment ID, Order ID, Payer, Email, Method
  and Status, and the footer "This is a computer generated receipt." It saves as
  `receipt-<paymentId>.pdf`. Dark mode and phone width were checked on the card and the list; the PDF is
  the same on any theme.

Server
- `payments` collection and repository table.
- `recordPayment()` writes the row, `receiptOf()` shapes the receipt body (amount in words with Indian
  grouping, IST paid-on label, method label, footer) and `paymentCard()` shapes the row the pages render.
  Mentor booking, credit top-up and both plan-activation routes record and return their payment.
- `GET /api/v1/payments` returns the caller's own paid rows with the total.
  `GET /api/v1/payments/:id/receipt` returns one receipt and 404s on anyone else's payment id.

Docs
- README section 16 gains "Payment slips": the three pay points, both endpoints, what the slip carries
  and the simulated-until-Razorpay state.
- This entry.

## 2027-01-02 (climb illustration withdrawn)

The staircase card that briefly sat in the student dashboard's right column is gone at Kevin's
request: component, import and placement all removed, and the right column is back to its plain
layout with no placeholder. Nothing else changed.

## 2027-01-02 (clearing notifications)

App
- Every notification row carries its own clear button. On a pointer device it sits at 70% strength
  and comes forward on hover or keyboard focus; on a phone it is a 36px target that is always
  visible, because a hover-only control disappears on touch.
- The panel header has **Clear all** next to **Mark all read**, and it asks first: "Clear all 3
  notifications?" with Cancel and a red confirm. Marking read never deletes anything, and the
  confirm copy says so.
- Both actions return the fresh unread count, so the badge updates on the spot, and the removal is
  written to the store, so a reload does not bring the rows back.
- Empty panel: "No notifications" and one line saying everything is caught up.
- The header no longer wraps its two actions onto separate lines: the panel is 384px on desktop and
  the header pills are tighter. At phone width both actions sit on one line with the title.

Server
- `DELETE /api/v1/notifications/:id` removes one of the caller's notifications and returns the new
  unread count; `DELETE /api/v1/notifications` removes all of the caller's own.

Docs
- README section 16 now separates reading from clearing and documents both endpoints.
- This entry.

## 2027-01-02 (a reason to come back, on every dashboard)

App
- **A progress card on each role's dashboard.** `GET /api/v1/motivation` reads the store and returns
  what this person has already done plus the next reachable step, and `app-motivation` draws it: a
  progress ring, a headline that changes with the numbers, one short line, the next milestone, and
  the milestone chips themselves (earned ones filled with a tick, the rest pale and dashed).
- Student: profile completeness, resume on file, first verified skill, aptitude cleared, first
  application, first offer. Recruiter: first role posted, first candidate, first shortlist unlocked,
  ten candidates, first hire. TPO: first student placed, ten placed, five drives open, marksheet
  queue clear, 25 verified badges. Mentor: listed, first session, five sessions, rating 4.5 or
  better, ten sessions. Super admin: first college, 100 students, 10 drives, 100 applications, five
  colleges live.
- Every figure is counted from the database; a milestone the store cannot measure is not on the card
  rather than being invented. The card sits on the dashboard only (the admin platform page keeps its
  management tables), and it is styled with the same glass surface, accent ring and two-tone icons as
  the rest of the app, in light and dark, and stacks cleanly at phone width.

Docs
- This entry.

## 2027-01-02 (super admin: the figures belong to the dashboard)

App
- The platform-wide figures (colleges, students enrolled, drives posted, applications received,
  annual run rate, average per college, students per college, applications per drive) now appear on
  the admin **Dashboard** only. The **Platform** page no longer repeats them: it is the management
  page, with the search list, the user table and the announcement panel, and its heading says so
  ("Users & announcements"). Both routes share one component, so the page flag now follows the route
  instead of being read once.
- The dashboard keeps the "Platform right now" strip and the "Open colleges & plans" link under the
  cards.

Docs
- This entry.

## 2027-01-02 (files cached on the device, and never a stale face)

App
- **Device cache for three files.** College logo, profile photos and resume PDFs are now kept in
  IndexedDB on the user's own device instead of being pulled from the server every time. Each entry
  is keyed by the signed-in user, the kind of file, the owner and the version stamp the API puts on
  the URL, and carries the moment it was cached. Signing out leaves the cache alone, so coming
  straight back is instant; an entry older than 24 hours is deleted the next time the app opens, and
  the file is fetched from the server again.
- **A replaced photo can never come back.** The stamp in `photoUrl`/`logoUrl` is the server's current
  version. Before a cached file is used, every entry for the same owner with a different stamp is
  deleted, so an old picture is not just unused, it is gone. Nothing is drawn from the remote path
  either: the avatar shows initials until the bytes resolve, so the previous photo cannot flash for a
  frame while the new one loads.
- **Write-through.** Uploading, replacing or removing a photo updates the device cache in the same
  action, and saving or deleting a resume does the same, so the session that made the change never
  reads the old bytes.
- **Failures fall back, they do not break.** A missing or unreadable blob is dropped and refetched, an
  endpoint that answers 500 or a network that is gone leaves initials in place, and no page waits on
  the cache to render. With IndexedDB unavailable (private mode, blocked storage, quota) every read
  goes to the network as before.
- `img-src` in the Content-Security-Policy now allows `blob:`, which is how a cached image is drawn.

Docs
- README gains a "Files cached on the device" section: the 24-hour rule, the per-user keys, the
  version check, what happens on a corrupt entry or a failed fetch, and the shared-computer caveat.
- This entry.

## 2027-01-02 (profile photos, and education as a list)

App
- **Profile photos, every role.** A person can upload a photo from their own profile page: pick an
  image, see it in the avatar before saving, save, replace or remove it. Student, TPO, recruiter,
  mentor and platform admin all have it (the four staff roles share the account card, so it is one
  control). The browser centre-crops to a square and re-encodes at 512x512 before anything leaves
  the page, so a wide or tall picture is never stretched by a round container, and the stored file
  stays small. Storage is the module that already takes resumes and logos: Cloudinary when the three
  keys are in `server/.env`, local disk otherwise, PNG/JPEG/WebP only, 1 MB ceiling, magic-number
  checked on the server.
- **A face wherever a person is identified.** Header avatar (desktop chip and phone greeting),
  drawer/header account chip, pipeline candidate cards and the stage drawer, the TPO student list,
  the marksheet verification queue, recruiter applicants, the mentor cards (student view and public
  pages) and the placement-cell block on the TPO dashboard. `app-avatar` is one component: photo when
  there is one, initials when there is not, and initials again if the image fails to load. The host
  is sized by the caller, so a photo and initials occupy exactly the same box and no layout shifts.
- **Seeded faces.** Three demo students (Aarav Mehta, Diya Shah, Ishita Patel) and one mentor (Sneha
  Iyer) ship with a small illustration in `server/seed-assets/photos/`, so a fresh install shows the
  feature without anyone uploading first. Everyone else keeps their initials, which is the point.
- **Education is a list, not a row.** The resume builder's education section takes any number of
  entries, each with degree, field, institute, start year, end year or "still pursuing", and
  grade/CGPA. Entries can be added, removed and moved up or down; the first row is prefilled from the
  student's own record, and a single row stays when the list is emptied. The preview and the PDF the
  builder produces print every entry, in list order, instead of only the first one.
- **No storage detail in any response.** A photo is served from `GET /api/v1/photos/:userId` as
  bytes; the API returns only `photoUrl`, which is its own path with a cache-busting stamp. Provider,
  public id, folder and any Cloudinary URL stay on the server, and a Cloudinary copy is read
  server-side and streamed rather than redirected to. The upload sweep knows about photos too, so a
  photo past the TTL is deleted and its record cleared like any other upload.

Docs
- README gains the profile-photo section (storage table, limits, the public read route) and the
  resume-builder education note.
- This entry.

## 2027-01-02 (quick actions, panels and the phone drawer)

App
- **Quick-action row.** Every action in the phone quick row has its own two-tone glyph and its
  own tint on a glass chip: recruiters, pipeline, insights, plans, assistant, coding, job board,
  applications and mentors. The glyphs are a new family drawn on the same 24x24 grid (one soft
  silhouette, one solid shape, a 2px detail line), the drawing itself is sized at 25px so it is
  not lost in the 52px circle, and the chip has a lit top edge, hover lift, pressed state and a
  keyboard focus ring. Row layout, size and order are unchanged.
- **Notifications panel.** The header's phone rule that turns header buttons into 38px circles
  was also catching "Mark all read", which is why its label painted outside the panel. It is a
  normal pill now, the header can wrap, and the panel is edge-to-edge with margins, so nothing
  scrolls sideways at 360, 390 or 430. Titles and bodies wrap, the unread dot and timestamps are
  swept, and the panel has its own tinted surface and shadow in both themes.
- **Phone drawer.** Tapping More brings the whole menu up in front of the page, pinned between
  the header and the tab bar. The list takes the space that is left and scrolls inside the sheet
  if the screen is short, so Assistant, Dark mode and Sign out are always on screen. A scrim
  behind it dims the page and closes it on tap. Those three rows now use the same colour and
  weight as the nav rows in light and dark.
- **Assistant panel.** It opens over a scrim with a tinted surface, an accent border and a deeper
  shadow, so it reads as a layer that just opened rather than more page. The notifications panel
  gets the same treatment. The input placeholder is short enough to fit at phone width.

Docs
- This entry.

## 2027-01-02 (the health endpoint stops naming his accounts)

App
- `GET /api/health` is public, so it now reports states only. Removed from its payload: the
  MongoDB connection string and host, the sending mail address (`MAIL_FROM`), the SMTP host, and
  the Cloudinary cloud name. It still answers with `ok`, `service`, `version`, the database mode,
  the resume and logo storage mode, the email/WhatsApp/SMS mode and the upload sweep settings, so
  it stays useful for a demo and for a deploy check.
- The two upload responses that echoed the same storage settings (resume upload, college logo
  upload) are trimmed the same way: mode, key shape, accepted types and the size limit, no cloud
  name and no local folder path.
- Nothing else on the public surface echoes configuration. Checked `/public/plans`, `/public/jobs`,
  `/public/tenants`, `/public/colleges`, `/public/mentors`, `/auth/reset-password` and `/logos/:id`
  with mail and Cloudinary settings filled in: no address, host, cloud name or relay name appears.

Docs
- README: the API section says what `/api/health` returns and that it never returns the
  connection string, the sending address, the SMTP host or a cloud name; the notifications section
  shows the trimmed payload; the troubleshooting row no longer promises the URI.
- README known limits: notification mail leaves from a personal Gmail address through Brevo's SMTP
  relay, so a strict spam filter can file it as spam, and a real deployment would send from its own
  domain with SPF and DKIM.

## 2027-01-02 (the left panel becomes liquid glass)

App
- The left nav panel is now a glass slab rather than a flat navy column, styled after the
  liquid-glass reel: a blur with a saturation lift behind it, a lit top and left rim with a
  shaded bottom and right rim, an inner shadow so it reads as thick rather than tinted, 22px
  corners, and a specular highlight along the top-left that drifts slowly and follows the
  pointer a little further on hover.
- Rows are capsules. Hover is a faint glass pill with its own top highlight, and the current
  page is a milky, almost opaque pill with dark text, its own inner highlight and a soft halo,
  so the active item always reads at a glance. Section labels sit on the glass with a small
  text shadow.
- Dark mode is a second material, not the light one recoloured: deeper base, cooler rim, a
  bluer sweep, and a bluer milky active pill.
- The phone drawer is the same slab with only its page-edge corners squared off, and it is one
  column now: the panel footer (Assistant, Dark mode, Sign out) sits under the list instead of
  in a second grid cell beside it. The footer rows are also reset from the browser's default
  button fill, which had left them washed out on the glass. The bottom tab bar is untouched.
- Only the panel changed. Header, cards, page background and footer are as they were.
- Reduced-motion users get the same surface with the sweep held still.

Docs
- This entry.

## 2027-01-01 (the footer joins the glass pass)

App
- The public footer is no longer the flat navy slab. It is a frosted panel in the same family
  as the header and the cards: translucent surface on the theme tokens, a hairline border,
  22px corners, a blur behind it, and the same inset highlight. It reads correctly in dark
  mode too, because it no longer carries its own hardcoded colours.
- It now sits 26px clear of the content (18px on a phone) instead of starting exactly where
  the last card ends, which is what made the card look like it was sitting on the footer's
  edge. Nothing overlaps the footer on any public page, checked on /, /jobs, /platform,
  /plans and /access, and on a signed-in page.
- Column headings are small uppercase labels, links follow the accent colour on hover, and
  the print line keeps clear of the assistant button in the bottom-right corner.
- Same words, same two link columns, same print line: nothing new was written.

Docs
- This entry.

## 2027-01-01 (notifications that reach people, and six other gaps closed)

App
- **The bell.** Every signed-in role has one in the top bar, with an unread count and a panel that
  opens on click. "Mark all read" clears the list, and opening one marks it read and follows its link.
  Notifications are written when something happens to the person: a drive posted to their college
  (student and officer), a stage move, an interview round scheduled, an offer answered (the recruiter),
  a badge verified or rejected, a recruiter asking a college, a new application (recruiter and officer),
  a mentor session booked, a session cancelled, a rating received, a company verified, and every
  announcement.
- **Announcements now arrive.** The super admin's announcement reaches every active account: it is
  written into each bell as well as kept in the platform list, and the card says how many accounts got
  it. A placement cell has its own composer on the TPO dashboard that writes to its own students only
  (`POST /tpo/announcements`), with the count it reached. `GET /announcements` returns the platform
  announcements plus the caller's college ones.
- **Student, recruiter and mentor signups wait for an emailed code.** The same six-digit step the
  college form already had. With SMTP configured the account opens once the code is confirmed, and
  signing in before that answers `EMAIL_NOT_VERIFIED` and moves the page to the code step. With no
  mail settings on the machine the step is skipped and the account is usable at once: a missing
  mailbox never blocks a registration, the same way notifications fall back to the console.
- **The college enrols its own students.** `/tpo/students` has an **Add students** tab: one form for a
  single student, and a CSV upload with a template download. Every row is checked on its own and
  reported by line, so one bad line does not stop the rest; a refused line says exactly why. The CGPA
  the officer types is stored as approved, because the officer is the one who checks it.
- **The student job board can be searched.** Search by company or role, filter by category, by
  package (6, 10 or 15 LPA and above) and by "eligible only", with a Clear filters button and a
  "3 of 9 open drives" count, the same pattern the officer and recruiter lists use.
- **A student can withdraw an application** before an offer is on the table. Two clicks (Withdraw, then
  Confirm withdraw), the row stays in the college's pipeline labelled "Withdrawn by student", the
  history records who and when, and the recruiter and the placement cell both get a notification.
  Once an offer is extended the page says to decline it instead; an accepted offer cannot be withdrawn.
- **The platform administrator verifies companies.** `/admin/platform` has a Company verification card:
  pending first, with the drives and the recruiter on each row, and Verify or Reject. The recruiter is
  notified of the decision. `verifiedStatus` was a field nothing could ever change; it is a decision now.
- **A mentor sees who is coming, and a student rates the session.** "View student" on a booked session
  opens the student's college, roll number, branch, graduating year, CGPA, backlogs, readiness, verified
  skills and a link to the resume PDF (only for a student they hold a booking with). A student rates a
  finished session 1 to 5 with an optional line; one rating per session, stored on the booking and
  averaged onto the mentor, so the rating shows on every mentor card.

Server
- `announceTo()` writes one announcement into a list of accounts and returns how many it reached;
  `startEmailVerification()` is the one place a signup asks for its code, with the no-SMTP fallback.
- New routes: `GET /announcements`, `GET` and `POST /tpo/announcements`, `POST /tpo/students`,
  `POST /tpo/students/bulk`, `POST /applications/:id/withdraw`, `GET /admin/companies`,
  `POST /admin/companies/:id/verify`, `GET /mentors/bookings/:id/student`,
  `POST /mentors/bookings/:id/rate`. `canReadResume` now lets a mentor open the resume of a student
  who booked with them, and nothing else.

Docs
- README section 16 covers the bell, announcements, the signup code, the CSV import, the job board
  filters, withdrawal, company verification and mentor ratings.

## 2027-01-01 (small confirmations on the buttons and a real switch)

App
- A button that completes a call now says what happened, for about a quarter of a second, without
  the button moving: **Apply** becomes **Applied** on the student job board, a pipeline stage button
  becomes the stage the candidate reached (TPO and recruiter boards), **Approve** becomes
  **Approved** and **Send rejection** becomes **Declined** in the recruiter queue, and **Get
  report**, **NAAC report** and **Download resumes ZIP** become **Downloaded**. The board or card
  reloads right after the label changes, so the new state is what stays on screen.
- The pipeline stage counts in the top bar bump once when a count changes.
- The theme toggle's icon turns over as the theme changes.
- The placement policy checkbox is now a switch: a pill track with a knob that slides. It is still a
  checkbox with the same binding, so the setting saves exactly as before, and filter checkboxes
  elsewhere in the app are untouched.
- All of it lives in `client/src/app/core/micro.ts` and a single block at the end of `styles.css`;
  every animation is 150 to 320 ms ease-out and none of it runs under `prefers-reduced-motion: reduce`.

Docs
- README section 14e describes the three helpers, where each one runs, and the switch.

## 2027-01-01 (a profile page for every role)

App
- Every role now has a **Profile** page, last in its sidebar group: `/tpo/profile`, `/recruiter/profile`,
  `/mentor/profile` and `/admin/profile`. The TPO page is the college profile from the previous pass; its
  sidebar entry moved from under Dashboard to the bottom of the group so all four roles sit in the same
  place. The student page is unchanged and still lives under **Profile & resume**.
- Every one of those pages carries the same account section: the name on the account (editable), the
  sign-in email (fixed, with a line saying so), the role, and a change-password form with current, new
  and confirm. A wrong current password, a short new password or two passwords that do not match are
  each reported in place.
- Recruiter profile: the company's name and website are editable (a bare domain and a full address are
  both stored the same way); industry, verification state and drive credits are read-only.
- Mentor profile: areas of expertise (comma separated, up to 8) and the per-session rate are editable;
  rating, sessions taken and payout balance are read-only.
- Super admin profile: the account section only.
- API: `PATCH /auth/profile` (own name), `PATCH /auth/password` (current password checked, at least 8
  characters, every other session for the account signed out, the tab that made the change stays in),
  `GET` and `PATCH /recruiter/profile`, and `PATCH /mentor/profile`. Each one validates, writes an audit
  entry with the values before and after, and returns a clear message.

Docs
- README section 6 lists a Profile page per role and the mentor row; section 7 lists the account routes
  and the recruiter and mentor profile routes.

## 2027-01-01 (College profile page)

App
- TPO: a new **College profile** page at `/tpo/profile`, second in the sidebar after Dashboard. The
  placement cell can now change its own college details: name, city, domain, short code (the monogram
  drawn when no logo is uploaded), tagline and accent colour, with a colour picker beside the hex field.
  The same page uploads, replaces and removes the college logo. Save shows a success or error line the
  way the dashboard logo upload already does.
- The page also shows the record the college cannot edit: college ID, plan name, subscription status,
  student count and drive count, labelled read-only, with a line saying a plan change goes through the
  platform administrator.
- API: `PATCH /college/profile` for a TPO. It validates a college name of 2 to 80 characters, a city of
  up to 60, a domain that looks like a domain and no other college already uses, a short code of 1 to 3
  letters or digits (stored uppercase) and an accent that is a hex colour, then writes an audit entry
  with the values before and after. A domain another college holds comes back as 409 with that
  college's name in the message. The route is not gated on an active plan, so a college in read-only
  mode can still correct its own name and branding.

Docs
- README section 6 lists the new page; section 7 lists `PATCH /college/profile`.

## 2026-12-31 (Module D: offer CTC floor, NAAC report, seeded demo resume)

App
- Placement policy card: a new setting, Offer CTC floor (LPA), default 6. A student who has accepted an
  offer cannot apply to a drive below it. The check runs with the other eligibility checks at apply time,
  and the refusal names the offer the student holds, the CTC of the drive they are trying and the floor,
  for example: "You hold an accepted offer of 8.5 LPA for Data Analyst at Nexa Analytics. This drive pays
  4.5 LPA, below your college's 6 LPA floor for students who already have an offer." Students with no
  offer are unaffected, and the dream-offer upgrade is untouched. The same line appears on the student's
  job board, where every other eligibility check already shows.
- TPO dashboard: a NAAC report button next to the existing report. It downloads a CSV built for
  accreditation paperwork, with the academic year in the file name.
- Demo data: one seeded applicant now holds a real resume PDF, written under server/uploads the same way
  an upload is, so the recruiter resume bundle can be exercised end to end. One seeded drive sits below
  the 6 LPA floor so the policy refusal can be seen immediately.

Server
- `evaluateEligibility` gains the Offer CTC floor check, next to the existing offer policy check.
- `GET /analytics/naac-export` (TPO only) returns the accreditation CSV: branch-wise students, eligible
  and placed counts with placement percentages, offers by CTC band (below 6, 6 to 10, 10 to 15, above
  15 LPA), average and highest CTC per branch, drives and applications by category, and verified versus
  pending student counts. Every number is computed from the college's own students, drives and
  applications; "eligible" means the student passes every check for at least one open drive.
- `PATCH /tenants/settings` accepts offerCtcFloor; new colleges and the seeded colleges start at 6.
- Seed writes the demo resume PDF to disk at seed time and attaches the asset to the student record.

Docs
- This entry.

## 2026-12-31 (Module C: pipeline filters, bulk shortlist, resume bundle)

App
- Recruiter pipeline: a filter bar above the stages with college, branch, minimum CGPA, minimum test
  score and stage. The filters combine, the header shows how many of the recruiter's candidates match,
  each stage column counts only the filtered set, and Clear filters resets all five in one click. The
  test score used is the drive's aptitude gate score when the student has sat that test, otherwise the
  general aptitude score, and each row now shows it alongside roll number, branch, CGPA and college.
- A checkbox on every candidate and a select-all for the current filtered set, with a running count of
  what is selected.
- Bulk shortlist: "Shortlist selected" asks how many will move before doing anything, then moves them
  in one request. Each candidate goes through exactly the same rules as a single move, because both
  call the same server function: legal next stage, the aptitude gate, and the offer credit charge.
  Anyone the server refuses is listed by name with the reason it gave, so nothing is dropped silently.
- "Download resumes" builds a ZIP of the selected candidates' resumes: one PDF per candidate named
  roll number then name, plus an index.txt listing who is in the archive and who was left out and why.
  Only candidates whose PDF bytes are on the server are included; the count of included and missing is
  in the success message and in the archive's index.txt.
- Recruiter job form: a Job description box. It was the one part of the multi-college drive form that
  did not exist: the form collected role, package and every eligibility rule, but nowhere to describe
  the job, and the drive record had no field for it. The text is stored on every drive record created
  from that form and shown to students on the drive card.

Server
- `zip.js`: a small ZIP writer with stored entries, local headers, a central directory and CRC32, no
  dependency. Verified against `unzip -t` and by opening the extracted PDFs.
- `POST /applications/bulk-stage`: one request for a set of applications, per-candidate result, refused
  candidates returned with the server's own reason.
- `POST /recruiter/resumes/zip`: the bundle, built from the copy of each PDF the server already keeps
  (cachedResumePath), never from Cloudinary. Behind the recruiter role and scoped to the recruiter's own
  drives; someone else's application is reported as not included rather than served.
- The single-candidate stage move was refactored into one `moveApplication()` used by both the single
  and bulk paths, so the two cannot drift apart. `applicationCard` now carries the college name and the
  student's general aptitude score for the filters.

Docs
- This entry.

## 2026-12-31 (Module B: general aptitude test, scorecard, coding practice)

App
- General aptitude test at /student/aptitude, linked from the student sidebar. Three sections, Quant,
  Logical and Verbal, taken one at a time. Each section has its own clock that only runs while that
  section is open; when it reaches zero the paper moves to the next section by itself, and the last
  section ends the test. One question at a time with a palette beside it showing every question in the
  section as Answered, Marked for review or Not visited; clicking a cell jumps to that question. The
  test asks for fullscreen when it starts and shows a warning if fullscreen is left or refused, but it
  never blocks the paper. Answers and marks are kept in the browser; the paper is graded on the server
  from the bank, so a hand-edited payload cannot award marks.
- Instant scorecard when the test ends: overall accuracy, accuracy per section, the topics with the
  most wrong answers (with counts and the section they came from), and a rank among students of the
  same college who have taken the test, with the number of students ranked. The rank is computed on
  the server from stored attempts every time the scorecard is read, not in the browser. The same
  numbers are written to the student's general aptitude block on the profile, so the profile and the
  scorecard cannot disagree. Past attempts are listed with a link back to their scorecard.
- Coding practice at /student/coding, linked from the student sidebar. Split screen: statement,
  constraints and two sample cases on the left; editor and language picker on the right for C++, Java,
  Python and JavaScript. The contract is `solve(input)`, returning the answer as text. JavaScript runs
  for real in a sandboxed web worker with a three second limit and the output is compared with the
  expected output; a syntax error, a thrown error and a timeout are each reported as such. C++, Java
  and Python cannot run in this app, so Run Sample and Submit are labelled simulated everywhere they
  appear and the attempt is stored as simulated, never as a pass. Submit records problem, language,
  verdict and time.
- Five seeded problems: reverse a string, count the vowels, two sum indices, fizz buzz, palindrome
  check, each with a statement, constraints, two visible samples and a case that is not shown.

Server
- `aptitude-bank.js`: 54 questions, 18 per section, each tagged with its topic (Percentages, Ratios,
  Series, Syllogism, Reading comprehension and so on). `coding-bank.js`: the five problems with
  per-language starter code.
- New endpoints: `GET /aptitude/paper`, `POST /aptitude/attempts`, `GET /aptitude/scorecard/:id`,
  `GET /aptitude/history`, `GET /coding/problems`, `POST /coding/attempts`, `GET /coding/attempts`.
  Attempts are stored in two new collections, `aptitude_attempts` and `coding_attempts`, and survive a
  restart like the rest of the data.

Docs
- This entry.

## 2026-12-31 (Module A: eligibility feed, resume builder, application stepper)

App
- Student dashboard: a "Drives you can act on" card now sits at the top of the page. It lists the five
  most relevant open drives for the student's college (eligible and not yet applied first, then the
  ones out of reach, applied last). Each row carries company, role, package, closing date and an
  Eligible or Not eligible badge, and every ineligible row says why in the student's own terms, for
  example "Needs 7.5 CGPA, you have 6.8", "2 backlogs allowed, you have 2", "Needs 90% on the general
  aptitude test, you have 78" or "Needs the Python badge". The reasons are read from the eligibility
  checks the server already returns, not recalculated. Eligible rows have a View that opens the drive
  on the job board (`/student/drives?drive=<id>`), and the card links through to the board. The old
  drives table at the bottom of the dashboard is gone, since this replaces it.
- Resume builder at /student/resume-builder, linked from the student sidebar. Form on the left for
  name and contact, education, skills, projects and internships, prefilled from the profile (name,
  email, phone, headline, branch, graduating year, CGPA, college, verified skills). A live A4 preview
  on the right keeps a single column, plain headings, no tables, no icons. "Download PDF" saves a real
  single-page A4 PDF built with jsPDF in the browser; "Save as my resume" builds the same PDF and
  posts it to the existing POST /api/v1/students/me/resume as application/pdf, then reports success or
  the server's error. The upload flow on Profile & resume is untouched: uploading a PDF, replacing it,
  deleting it and the /api/v1/resumes/:id view all work exactly as before, and either route leaves the
  student with one resume that recruiters and drive applications use.
- Student applications: each card now leads with a horizontal stepper - Applied, Test, Interview,
  Offer - with completed stages marked done, the current stage ringed, and a rejected application
  marked as stopped at the stage it failed (read from the stage history the API already sends). The
  aptitude note, offer answer, rounds and detail below the stepper are unchanged.
- New client dependency: jspdf ^2.5.2. No new server routes, no external services.

Docs
- This entry.

Not verified in this pass
- No ng build and no browser run here. Checked: jsPDF 2.5.2 installs and the PDF builder pattern
  produces a valid single-page A4 PDF (%PDF-1.3 header, one page) outside Angular, and every changed
  template and class is balanced. The Angular build itself is unverified.

## 2026-12-30 (job board detail, mentor cards)

App
- Student job board: every drive card now carries a green View button, and View opens that drive's
  detail in a panel with the role, company, category, package, seats, batch, branches, the aptitude
  cutoff and whether the drive has an aptitude gate, the required skills, the full eligibility check
  list, and the Apply button. Apply is the same call as before and stays disabled until every check
  passes; a successful apply closes the panel and reloads the board.
- Student mentors: the table is now a card grid. Each card shows the mentor's initial, name, rating
  and session count, the rate, the bio, expertise chips, a date picker and a "Hold Rs X" button, the
  mentor's open slots as one-click times, and a line counting that mentor's held sessions on the
  calendar. Hold books the slot the picker shows through the same bookMentor call the slot buttons
  used, and refuses with a clear message when the picked time is not one of the mentor's open slots.
  The sessions table below is unchanged.
- Mentors now carry a rating and a session count, seeded for the demo mentors and exposed on the
  mentor card. The sign-in page's demo list is one row per role, matching the reference.
- The sign-in and registration layout was not touched in this pass.

Docs
- This entry.

Not verified in this pass
- No build and no run here. Checked the mentor card layout against the real stylesheet in a static
  harness at 1366 and 390 (three cards per row at 1366, one per row at 390, no horizontal overflow).
  The Angular templates themselves are unbuilt.

## 2026-12-30 (auth swap and pipeline sections)

App
- The sign-in page is a centred grid, so a child asking for 100% resolved against a column sized to
  its own content and the whole layout collapsed to about 190px a panel. The grid column now spans
  the page, the swap takes min(1120px, 100%), each panel is half of it (548px at 1366), the panels
  stretch top to bottom and scroll inside themselves, and the swap clips the panel that has slid out
  so nothing widens the document.
- Sign in and registration now share one two-panel layout. Sign in puts the information panel on the
  left and the form on the right; Create account trades their places, the information sliding right
  while the registration form comes in from the left, the two crossing over 620ms, and the same
  animation runs in reverse going back to Sign in. The registration form is the existing
  RegisterComponent in a new embedded mode (no page header, no back bar, its own "Sign in" and "Back
  to sign in" buttons now switch panels instead of navigating). On a phone the two stack and the
  arriving panel slides up rather than crossing, and nothing moves under prefers-reduced-motion.
- The pipeline is a vertical list, one section per stage, in the order Applied, Shortlisted,
  Aptitude / Test, Technical, HR, Offer extended, Offer accepted, Rejected. Each section carries its
  own count and lists only its own candidates; every row has a View button that opens the candidate
  record, and the college view keeps the same record dialog with the stage moves and the round
  scheduler. The recruiter rows keep their stage-move buttons beside the View button. The navbar's
  stage links still pass ?stage=..., which now outlines that section instead of filtering the list.

Docs
- This entry.

Not verified in this pass
- No build and no run in this environment. The risky spots are the login template restructure (the
  existing card is now wrapped in .auth-panel), the embedded input on RegisterComponent, and the
  @for over stage sections in the two pipeline components.

## 2026-12-30 (aptitude system and landing header)

App
- Drive categories. A drive carries a category from a fixed list: IT, Software, Core Engineering,
  Finance, Sales / Operations, Design, Video Editing, Content Writing, Pure Coding / Hackathon.
  Aptitude is compulsory for the first five: `requiresAptitude` is forced on when the drive is created
  and PATCH /drives/:id/aptitude refuses to switch it off for them (409). The other four keep the
  existing recruiter switch and its existing "candidates already reached the stage" lock. The helpers
  (`DRIVE_CATEGORIES`, `APTITUDE_COMPULSORY_CATEGORIES`, `aptitudeIsCompulsory`, `driveNeedsAptitude`)
  live in server/src/engines.js and are mirrored in client/src/app/core/models.ts for the templates.
- Per-drive general aptitude cutoff. POST /drives takes `minAptitude` (1 to 100, blank means none) and
  stores it on the drive. The eligibility engine adds a "General aptitude" check, so POST
  /drives/:id/apply refuses a student below the cutoff through the 422 and reasons list it already
  returns for CGPA and skills. Checked directly: a student on 78 against a 90 cutoff is refused with
  "Your score 78 / required 90", the same drive at 60 passes, and no cutoff passes.
- Student general aptitude score: one sitting, Quantitative, Logical and Verbal, with the date. It is
  separate from the skill badges and shows on the profile as a score chip with its three parts.
- Portfolio link on the profile, shown on the profile summary, editable next to the other fields, and
  used on the recruiter's candidate record.
- Screens: category and cutoff on the recruiter's and the college's create-drive forms, with the
  aptitude checkbox locked and a line saying why for the five compulsory categories, and the
  portfolio line for the rest; category and cutoff on both drives tables and on the student job board;
  general aptitude and portfolio on the candidate record, with a portfolio block on the categories
  that have no aptitude gate.
- Seed data: every seeded student now has a general aptitude score and a portfolio link, and every
  seeded drive has a category and, where it makes sense, a cutoff. drv-8 (Product Designer, Dumas) is
  the one drive that skips the aptitude stage, so the difference is visible next to the compulsory
  ones.
- Landing header. The bar is in flow instead of sticky, opaque, and forms its own stacking context,
  so it reserves its own height and nothing inside it can paint over the hero. Below 960px the nav
  drops to its own full-width row instead of being hidden at 860px, so the wordmark is never squeezed.
- Page transitions on every route change, with the browser's view transitions: the leaving page slides
  out and fades while the arriving page slides in from the other side and crosses it. A browser back
  reverses the direction (the root component marks the document `data-nav="back"` from the router's
  NavigationStart trigger). Nothing moves under `prefers-reduced-motion: reduce`.

Docs
- This entry. README is unchanged; the category list and the compulsory set are documented in the
  stylesheet comment and in the engines module.

Not in this pass
- The notification panel. The demo has an in-app bell and panel; this app has none at all, in any
  client component. Notifications are server-side only (email, SMS and the in-app log written by
  notify.js), so there is no panel here to restack. Porting it would mean building a bell, a panel and
  an in-app list as a new feature, not fixing one.

## 2026-12-29 (fixed shell at phone width)

App
- The signed-in shell was locked to the viewport only at 1024px and up; on a phone every route fell
  back to normal page scrolling, so the whole document moved and the nav scrolled away. The same rule
  now holds at 760px and below: the header and the nav stay put and the content column is the only
  thing that can scroll. Measured on all 24 signed-in routes at 390x844: document overflow 0 on every
  one of them (it was 380 to 8218px before).
- The list pager now shrinks a phone page below the match count: the floor is two rows at 760px and
  below instead of five, so a list page fits rather than running off the screen. /tpo/students
  2880 -> 1799, /tpo/verification 2170 -> 1771, /student/skills 2438 -> 1094.
- Phone spacing tightened: content padding, page head, card head and body, KPI padding and card rows.
- What still does not fit in 844px and is not forced: pages built from many stacked panels -
  /admin/platform 6612px, /tpo/insights 3399, /recruiter 2674, /recruiter/credits 2654,
  /tpo/pipeline 2363, /student/drives 2514, /tpo/plan 1426, /admin/tenants 1450, /student 1431. They
  scroll inside the content column with the nav still fixed. Fitting them means cutting panels or
  splitting them into tabs, which is a design decision, not a CSS one.

Demo
- Same fixed shell and same pager floor in the hosted demo at 640px and below. Measured on the live
  demo at 390: the app's own document overflow is 0 (48px comes from the File wrapper's header), the
  content column scrolls with the nav fixed. Generation 70.

Docs
- This entry. README's phone notes stay as they were; the shell rule is documented in the stylesheet.
## 2026-12-29 (college search by name, short code or city)

App
- The platform admin's Colleges & plans table has a search field: matches by college name, by short
  code and by city, case-insensitive, debounced 200ms, with a Clear button and a `1 of 5` count. The
  logo stays on every row, and an empty result says so instead of showing a blank table.
- The public "already on the platform" strip has the same search. With a query active each result
  shows the college name next to its logo, so a logo is never the only thing to recognise a college
  by; the code tiles are unchanged when the field is empty.
- Fixed while building it: the strip's result chip was inheriting the 30x26 tile box, so the college
  name spilled over the fact rows below on a phone. The tile size now applies only to the static code
  tiles, and the result chip sizes to its content and wraps.
- Verified at 1366x900 and 390x844: typing "narm" in the admin list left one row (Narmada, with its
  logo) and the count read 1 of 5; typing "surat" matched the four Surat colleges by city; on the
  strip, "narm" left one chip with the NCE logo and the name, and Clear brought all four back.
- Not built, deliberately: no reverse-image or logo matching.

Demo
- Same two searches in the hosted demo, and the same tile-size fix. Verified on the live demo at 390:
  typing "narm" in the strip leaves the Narmada chip with its logo and name.

Docs
- README: a short section on the college search and what it does not do.
## 2026-12-29 (registration gate and code sign-in, in the app)

App
- A college that registers is created unverified: the form emails a six-digit code to the address typed
  on it and the page shows the code step, naming that address. The account is not usable until the
  code is confirmed; the verified code returns the session the form used to return, and the page lands
  on the plan page signed in.
- Signing in before confirming answers 403 `EMAIL_NOT_VERIFIED`; the sign-in page catches that code and
  moves straight to the code step for that address instead of leaving him stuck.
- If the mail cannot be sent at all (no SMTP), the registration is rolled back: no unverified account,
  no college holding the name or the short code, and a plain message naming the five variables in
  server/.env. A registration abandoned without confirming its code is cleared the next time the same
  address registers, so it can never block that address later.
- New "Use a code instead" on the sign-in form for a college or recruiter account: email, then the six
  digit step, then signed in.
- The four demo logins still sign straight in with no code.
- Verified at 390x844 against a real SMTP conversation: registered Navyug Institute of Design, the code
  step named tpo@navyug.edu, signing in with the password before confirming answered 403
  EMAIL_NOT_VERIFIED, the emailed code moved the page to /tpo/plan signed in, the password worked
  afterwards, the demo login still answered 200, and "Use a code instead" showed the same step.

Demo
- The demo cannot send email, so its register form now says so where the code step would be: it names
  what the real app does and that this page signs you straight in instead of pretending a code went
  out. The sign-in note now says reset-by-code and sign-in codes live in the app you run yourself.

Docs
- README: the registration gate, the rollback, the abandoned-registration cleanup and the code sign-in
  are described in the one-time-code section.
## 2026-12-29 (password reset by emailed code, in the app)

App
- The reset page is now the code flow: email, then six digit boxes, then the new password. The boxes
  take one digit each, advance on entry, accept a pasted code, and are 42-46px with 20px text so a
  phone neither mis-taps nor zooms. A countdown runs the Resend, and the text says the previous code
  stops working as soon as a new one is sent.
- Plain-word failures: a wrong or expired code says exactly that; `EMAIL_NOT_CONFIGURED` says this
  computer is not set up to send email and names the five variables in `server/.env`; a refused
  message says the mail server did not accept it. No generic "something went wrong".
- The code goes to the address typed on the form, never to `SMTP_USER` or a configured fallback.
  `SMTP_USER` is the sender only.
- Verified at 390x844 against a real SMTP conversation: requested a code for tpo@tapi.edu, read the
  six digits out of the delivered message, typed them into the boxes (the page moved itself to the new
  password step), set a new password, and the page confirmed it.

Docs
- README: the one-time-code section now states the destination rule in plain words and describes the
  reset page.

Still open: the registration verify step (and making an unverified account unusable until the code is
confirmed), the "use a code instead" option on the login form, and the demo copy for those two screens.
## 2026-12-29 (email: one-time codes and the drive-posted notification)

Server
- New `server/src/otp.js`: six-digit codes that work once, expire in ten minutes and burn after five
  wrong tries. Purposes: `register` (verify a college's contact address), `reset` (password reset
  without a link) and `login` (sign-in code for a college or recruiter account).
- New routes `POST /api/v1/auth/otp/request` and `POST /api/v1/auth/otp/verify`. A verified `reset`
  code returns a one-use `resetToken` that the existing `POST /api/v1/auth/reset-password` accepts, so
  the password rules and session revocation are the ones already tested. A verified `login` code
  returns the same session payload as a password login.
- Codes are sent by real email only. No SMTP settings: `503` with code `EMAIL_NOT_CONFIGURED` and a
  message pointing at `server/.env`. A refused message: `502`. `OTP_TEST_HOOK=1` is a test-only switch
  that prints the code and returns `devCode`, so automated checks can finish a flow without a mailbox;
  it is off by default and no page shows it.
- The four demo logins are untouched: `POST /api/v1/auth/demo` never asks for a code.
- New drive-posted notification: every opted-in student of the college and its placement officer get a
  short mail with the role, company, CTC, closing date and one link. Fired from the drive route, so
  seeded drives do not send anything.
- `server/.env.example` documents `OTP_TEST_HOOK` next to the SMTP block.

Verified against a real SMTP conversation (a local sink on 127.0.0.1:2525, no changes to the code
path): a reset code arrived as a well-formed message (From/To/Subject/Date/MIME, plain text with the
six digits), verify returned a reset token, the new password signed in (200), and the demo login
still worked (200). A TPO moving an application to HR Round mailed the student "Application update:
HR Round" with one link, and posting a drive mailed "New drive: QA Engineer at Zeta Systems". With no
SMTP and no hook, the OTP route answered 503 `EMAIL_NOT_CONFIGURED` and sent nothing.

Docs
- README: new section on the one-time codes (routes, purposes, the 503 behaviour, the test hook and
  what it is not), the drive-posted row in the notifications table, Gmail app-password walkthrough
  kept and an alternative provider named, the stale "No mail is sent" line in Known limits corrected,
  the two OTP routes added to the API table and `notify.js` / `otp.js` added to the project tree.

Still open: the client screens for the code flows (enter the code, resend, and the reset-by-code
form). The API is in place and verified; the pages are the next pass.
## 2026-12-29 (search fields on list pages did nothing)

App
- Cause: the page-search enhancer in `app.component.ts` writes its row counter with
  `count.textContent = ...` on every render, and the enhancer is itself scheduled by a MutationObserver
  watching `childList`. Replacing that text node is a mutation, so the observer rescheduled the
  enhancer on the next frame, forever: about 60 render passes a second, with nobody touching the page.
- Every pass ended with `input.value = st.query`, restoring the box from the last committed query. A
  typed character was wiped about 16ms later, before the 120ms debounce could read it, so the debounce
  always saw an empty box. The field never filled and the list never filtered. This was not
  phone-only: it failed at 1366 as well, and only on pages with a long enough list to get a search row.
- Fixed by writing only where the state actually differs (counter text, row `hidden`), restoring the
  input value only when the input is not the focused field and the value differs, and guarding the
  `hidden` writes. Idle mutations on those pages: ~60 a second before, 0 after.
- Second defect, phone only: below 760px a table row is a `display:block` card and the search row is a
  `display:flex` bar, so the browser's own `[hidden] { display: none }` lost to those author rules and
  filtered rows stayed on screen even when the filter had matched. Added
  `[hidden] { display: none !important }` to `styles.css`. Filtering is now visible at 390.
- Third defect: the TPO Students search and filters read plain fields (`query`, `branch`,
  `verifiedOnly`) inside a `computed()`, so typing updated the field but never invalidated the filter.
  They are signals now, bound with `[ngModel]` / `(ngModelChange)`.
- Verified at 390x844 and 1366x900 by typing into the field and reading the list back: Student
  Skills & assessments "pyth" -> one row (Python); TPO Students "aarav" -> one row (Aarav Mehta);
  register (recruiter tab) college search "nar" -> one option (Narmada). Idle mutation count 0 on the
  list pages.

Demo
- The same enhancer loop and the same `[hidden]` rule fixed in the hosted demo (`main.tsx`,
  `style.css`). Verified on the live demo at 390: typing "pyth" in Skills & assessments keeps the text
  and filters the card list to the Python badge.

Docs
- README and DEPLOY unchanged; this entry covers the pass.
## 2026-12-29 (college logos: upload at registration and from the dashboard)

App
- A college can upload its logo at registration, and replace or remove it later from its own
  dashboard (**College logo**, next to the branding fields). PNG, JPG or WebP, 1 MB, checked by
  content type and by the file's own magic bytes.
- One upload path, not two: the logo goes through the same `server/src/storage.js` module as the
  resume upload. Cloudinary's `image/upload` when its keys are set, otherwise
  `server/uploads/<tenantId>/logos/<uuid>.<ext>`. The demo colleges' logos ship as files in
  `server/seed-assets/logos/` and are served through the same route.
- `GET /api/v1/logos/:tenantId` is public on purpose: the logo is drawn on the public "already on the
  platform" strip, so a visitor with no session has to be able to load it. It 404s for a college with
  no logo.
- The logo is drawn where the college mark was already drawn: the public landing strip, the platform
  admin's **Colleges & plans** list, the TPO dashboard header, the top bar of every signed-in role,
  and the register form's preview. A college with no logo keeps its initials monogram in every one of
  those places, so a mixed list never looks half-broken. The seed leaves **Rander Polytechnic**
  without a logo so the fallback is visible on a fresh install.
- `/auth/me` now merges `branding.logoUrl` back into the tenant settings it returns. Without that the
  top bar and the dashboard header had no logo after a reload even though the upload had worked.
- `GET /api/health` reports the storage mode under `logos`.
- Not built: finding a college by its logo. No reverse-image search, no logo matching.

Docs
- README: new section *College logos: one upload path, drawn wherever the college appears* with the
  three storage modes, the exact paths, the public route and the fallback rule; `/public/colleges` and
  the two logo routes added to the API tables; `storage.js` and `seed-assets/logos/` added to the
  project tree; the *Files* and *Logos* lines in Known limits rewritten, since resumes and logos are
  now real uploads and logo search does not exist.
- DEPLOY: the serverless-disk note now covers logos as well as resumes.
- Demo: the same feature in the static build. The five demo colleges carry placeholder logos, Rander
  keeps the monogram, a TPO can upload or remove one (kept as a data URL in the browser store), and
  the storage keys moved to `cpp.v6.db.*` so the new seed is picked up.

## 2026-12-29 (phone widths: stacked tables, equal packs, /pipeline cut)

App
- Every table turns into one card per record at 760px and below, up from 640px. On a phone-width frame
  the layout box can be wider than the screen, so the old breakpoint left the table a scrolling table
  and clipped the row action at the card edge. The action button is now full width inside the card.
- The credits page packs sit one per row below 860px (the shared `.g3` rule), so the three packs are
  equal width and nothing is half-width.
- A table row's action button now spans the whole card at phone width. It was a grid item in the value
  column, so on a 332px card it came out 182px wide; it is now 306px, the card width minus its padding.
- The public `/pipeline` page no longer carries a second copy of the FAQ. It has its own route and a
  header link, so the duplicate block was pure height. With it gone the page needs no scrolling at
  1366x650 or 1440x650 (measured 0px over).
- The pipeline section now fills the window and centres its content vertically, the same treatment
  `/roles` gets, so the space under the two panels reads as deliberate instead of as a page that ran
  out. Measured 586px tall at 1366x650, page exactly 650, no scroll.
- Verified at phone width (390x844, signed in as recruiter on `/recruiter/credits`): both table
  wrappers 0px over, rows stacking as cards, packs 332px each, page width 390 with no horizontal
  scroll.
- The stage filter pills in the top bar now wrap onto a second line on a phone instead of scrolling
  sideways. The sideways scroller left the last pill half off the right edge, which reads as the same
  clipping as a cut-off table action. At 390 the five pills take two lines, the strip is 0px over and
  the rightmost pill ends at 324px of 390.
- The side nav under the top bar is a two-column grid at phone width instead of a sideways scroller.
  It had the same defect as the stage pills: the last item was cut at the right edge. Equal cells keep
  it reading as one tidy block, separate from the top bar, and every item stays a full 40px tap target.
  At 390 a TPO sees all eight items in four rows (nav 195px tall), a recruiter all five in three rows
  (149px).
- Swept every signed-in page for all five roles at 390x844 (24 pages): no horizontal scroller, no
  element past the right edge, page width 390 on every one.

Demo
- Packs are a three-column grid on a wide frame and one full-width column below 560px, replacing the
  rule that gave two on the first row and a wider third on the second.
- The stacked-card breakpoint moved from 640px to 760px, so the "Your drives" table and the credit
  ledger become cards on a phone and the "Unlock" button spans the card instead of being cut off.
- Published as generation 61; generation 60 was the first attempt, which still split the packs 2+1 at
  700px wide.
- Stage pills wrap on a phone, same as the app. Published as generation 64 (the rightmost pill ends at
  298px of 390).
- Tried the same vertical centring on the demo's `/pipeline` (generation 62) and reverted it in
  generation 63: the hosted frame is sized to the content, so a minimum height pushed the two panels
  below the fold. The demo page has no dead space to centre, because the call-to-action band and the
  footer follow it.

Docs
- README: the phone section now says 760px and explains why.
- This entry.

## 2026-12-29 (demo generation 41, list pages cleaned up)

Demo
- One search box per page: when a page already has its own filter row with a search field, the action row
  keeps the count and drops its own search field.
- Filter rows stay on one line: inputs inside a toolbar size to their content instead of taking the full
  card width and wrapping.
- The action row now sits under the page title. It looked for an `h1` only and this app titles pages with
  other headings, so it fell to the top of the page.
- Published as generation 41.

## 2026-12-29 (demo published at generation 40)

Demo
- The landing split is mirrored into the hosted demo: `/` is the first screen only and the rest of the
  page lives at `/platform`, `/roles`, `/access`, `/pipeline`, `/how`, `/plans`, `/faq`, with a public
  header carrying Platform, Roles, Pipeline, Plans and FAQ. Deep links work on the host.
- Fixed two demo-only faults found while verifying the split: the reveal animation left a route blank
  when the view changed (the observer now re-runs per view), and the list search bar could show on a
  public page (`.cpp-page-tools[hidden]` now hides).
- Published as generation 40; generation 38 and 39 were intermediate builds from this pass.

## 2026-12-29 (landing split, done properly)

App
- The landing page is now the first screen only: headline, subhead, both CTAs, the escrow note, the
  five candidate cards and the four-fact strip. It fits at 1366x650, 1366x768 and 1440x900 with page
  scroll 0.
- The old page's blocks moved, not rewritten, into their own routes, each with the public header:
  `/platform` (what it does, colleges), `/roles` (the five roles), `/access` (what each role can do),
  `/pipeline` (six stages), `/how` (three steps and the gate), `/plans`, `/faq`.
- Measured at 1366x650, page scroll: home 0, access 0, how 0, plans 0, faq 0, pipeline 5, platform 134,
  roles 309. Platform and roles still overflow slightly and need one more content cut.
- Public pages are no longer clipped by the desktop no-scroll rule (scoped to `body:has(.app-shell)`).

Docs
- `README.md`: the public route list.
- `CHANGELOG.md`: this entry.

## 2026-12-29 (public pages fix)

App
- Fixed a real bug: the desktop no-scroll rule was applied to `html, body` globally, so public pages
  (landing, login, register, mentor pages) were clipped with no way to scroll. It is now scoped to
  `body:has(.app-shell)`, so only the signed-in shell locks the page.
- Landing page still scrolls as one page. Splitting Platform/Roles/Pipeline into their own routes was
  attempted, broke the template, and was reverted to the last good version rather than shipped half
  working. The three nav links remain anchors.

Docs
- `CHANGELOG.md`: this entry.

## 2026-12-29 (admin split)

App
- Admin dashboard cut to the two number bands plus a "Platform right now" strip of colleges and their
  student counts. User management, announcement, job management, assessment settings, students by
  college, plan mix, the colleges table and recent activity moved to a new page, `/admin/platform`,
  one click from the nav. Measured at 1366x650: admin dashboard inner scroll 0 (was 1776), page scroll 0.
- Screenshot set regenerated for the admin pages; `v70-admin-platform.png` added.

Docs
- `README.md`: admin route note.
- `CHANGELOG.md`: this entry.

## 2026-12-29 (later) - demo mirror and publish

App
- One action row per page: a search box and a result count above the list, shown only when the page has a
  list of eight rows or more. Pages without a long list no longer show a stray search box.
- Fixed shell measured across routes at 1366x650: page scroll 0 everywhere; content-column scroll is 0
  on the list pages that paginate (drives, recruiters, applicants, colleges, mentor queue) and non-zero
  on the dashboards, credits, verification, pipeline, students and Insights.

Demo (hosted File, generation 36, then 37)
- Fixed shell, action row with search and count, ten-row pager with a shrinking page size, and the
  auth header on login and registration with a way back to the landing page.
- Generation 37: the TPO students page in the demo now has the same two tabs as the app
  (Students, CGPA queue with the waiting count and approve/reject), and `/tpo/insights` exists in the
  demo with the package distribution, status overview, skill gap, funnel, policy and audit log. The
  hosted link now matches the Angular screenshots.

Docs
- `CHANGELOG.md`: this entry.

## 2026-12-29 - no-scroll shell, plans copy, Vercel readiness

App
- Fixed shell on desktop: the header and nav stay put and the content column is sized to the rest of
  the viewport, so a signed-in page no longer scrolls the document. Mobile keeps normal scrolling.
- One action row per page carrying a search box and a result count, with a ten-row pager inside each
  list card. Search is debounced, keeps its query across paging, shows a "no matches" row, and the
  page size shrinks (floor five rows) until the content column fits.
- TPO students is one list per screen: tabs for "Students" and "CGPA queue", with the waiting count
  on the tab.
- TPO dashboard cut to the six numbers plus a compact pipeline strip. Package distribution, status
  overview, skill gap, funnel, placement policy and audit log moved to a new page, `/tpo/insights`.
- Landing page: the pricing section became a Plans section with feature lines only, no rupee amount,
  no percentage, no credit count. The first-screen strip's price cell became "Four sides, one
  pipeline". One line says pricing is shown once signed in; one line says students pay nothing.
  No price remains on the public landing page.
- Login and registration carry the landing header: logo, "Back to home" and the theme toggle.
  Login links to registration and back. Leaving either page with a typed form asks before discarding it.
- Login demo views fit the card without scrolling.
- Eligibility checkbox has a 32px hit area on mobile; the visible box stays 20px.

Deployment
- Database connection is env-driven: `MONGODB_URI` (Vercel / Atlas) or `MONGO_URI`, else the embedded
  MongoDB. When a URI is set and unreachable the server fails loudly instead of starting an embedded one.
- The Express app moved to `server/src/app.js`; `server/src/index.js` listens, `api/index.js` exports
  the serverless handler. `vercel.json` sets install, build, output and the SPA fallback.

Docs
- `README.md`: env var names, the two layout rules, deployment pointer.
- `DEPLOY.md`: new, the Atlas and Vercel steps written for a first-time deployer.
- `CHANGELOG.md`: new, this file.
- `server/.env.example`: `MONGODB_URI` documented.
- `README.md`: new "Project timeline" section - start 25 December 2026, 4:15 PM IST, elapsed computed
  by `npm run timeline` (`scripts/timeline.mjs`) instead of a typed number.
- `DEPLOY.md` reordered for an existing Atlas cluster: copy the string, add it in Vercel, allow
  0.0.0.0/0. Cluster creation is step 0, marked skippable, and the string is treated as a secret
  that never goes through chat.

## 2026-12-28 - mentor, credits and demo pass

App
- Public mentor list and mentor detail pages at `/mentors` and `/mentors/:id`, login return path.
- Mentor signup, approval queue at `/admin/mentors`, and a login gate for unapproved mentors.
- Drive credits: packs, per-credit pricing, shortlist unlock and offer charges, with a ledger.
- Pricing section on the landing page (later replaced by Plans, see above).
- Hosted demo mirrored: mentor pages, admin queue, credits screen, five-button login grid.

Docs
- `README.md`: mentor routes, credits endpoints, seed note for the pending mentor.

## 2026-12-29 - landing split, list-page fit, demo generations 40-54

App
- Landing page is now the home screen only. Each block moved to its own route: `/platform`,
  `/roles`, `/access`, `/pipeline`, `/how`, `/plans`, `/faq`, with a public header carrying the nav.
- List pages: one search box per page (the filter row keeps its input, the action row keeps only the
  count), action row always anchors under the page title, and filter rows stay on a single line.

Hosted demo (`/downloads/cpp-demo`, generations 40-54)
- `Landing.tsx` renders one section per route; route change re-runs the reveal observer (it was
  leaving freshly opened routes blank) and hidden page tools are really hidden.
- Table-fit system: `fitTables()` in `src/main.tsx` marks a `.cpp-table-wrap` with `data-tight` when
  its table is wider than the card. Tight tables switch to `table-layout: fixed`, share the width
  across columns and hide horizontal overflow, so nothing clips at the card edge.
- Students table got its own column widths (20% student, 62px branch, 44px CGPA, 58px backlogs,
  21% skills, 14% readiness, 42px apps, 112px profile). Readiness bar and score sit side by side
  again instead of overlapping, and skill chips wrap inside their column instead of running into
  the next one. The CGPA queue table keeps its own auto layout.
- Credits page: "Top up" and "Your drives" are stacked full-width cards; the two-column grid left
  the drives table too narrow for four columns.

Verified
- Overflow sweep on the live demo at 1280, 1366 and 1440 px: TPO students, CGPA queue, verification
  queue (3 tables), drives and companies, recruiters (2 tables), pipeline board, insights;
  recruiter drives, applicants, pipeline, drive credits (2 tables); student skills, mentor sessions;
  admin dashboard, colleges and plans, mentors; mentor sessions. Every table reports
  `scrollWidth - clientWidth = 0` inside its card at all three widths.

## 2026-12-29 - app tables get the same fixed-column treatment as the demo

App (Angular)
- `client/src/app/app.component.ts`: marks a `.table-wrap` with `data-tight` when its table is
  wider than its card. Runs in the same pass as the row labels and the ten-row pager, and again on
  window resize. Marked once per card, the CSS does the rest.
- `client/src/styles.css`: a tight table switches to `table-layout: fixed`, shares the card width
  across its columns, hides horizontal overflow, wraps skill chips inside their own column and keeps
  a 44px floor on the readiness meter.
- `client/src/app/pages/tpo/students.component.ts`: the students table carries `table--students`
  with named widths (20% student, 62px branch, 44px CGPA, 58px backlogs, 21% skills, 14% readiness,
  42px apps, 112px profile). The readiness bar and its score are a nowrap pair, so the score can no
  longer sit on top of the bar. The 120px inline floor that pushed the cell wide is gone.
- Verified by element geometry against the seeded API in a real build, not by the wrapper number:
  1280/1366/1440 need no marking and report no overflow on students, verification queue, drives and
  recruiters; at 1024 and 900 the students and verification tables mark tight, report
  `scrollWidth - clientWidth = 0`, and no element in a cell reaches past that cell's right edge.

## 2026-12-29 - landing pages give back vertical air on short laptop screens

App (Angular)
- `styles.css`: two short-viewport blocks (`max-height: 780px` and `700px`) trim the landing
  section padding, hero offset and section-head gap. Nothing is hidden and no type shrinks; the
  pages just stop carrying 78px of air top and bottom on a 650px-tall window.
- Measured at 1366x650 and 1440x650: no horizontal overflow on `/platform`, `/roles`, `/plans`
  or `/how` before or after. `/platform` still needs 152px of vertical scroll and `/roles` 345px
  at that height; the spacing change shaved the air but the pages are content-taller than 650px,
  so removing the rest needs a content cut, which is not made here.

Hosted demo (generation 55)
- Same two blocks copied into `src/style.css`. Inside the File the frame is 1253px tall at a
  1366x650 window, so the rule is inert there and the demo renders exactly as before; verified by
  opening `/platform` at 1366x650 after publishing.

## 2026-12-29 - public pages cut to fit a short window

App (Angular)
- `/platform`: the "Already on the platform" colleges strip is gone. The home screen already carries
  the five college monograms, and the strip was what pushed the page past the window. The heading and
  all three cards with their mockups stay.
- `/roles`: the five role cards are a 3-across / 2-under grid with tighter padding, and each
  description is a short line that fits on one line at desktop widths ("Onboards colleges and sets
  each plan." and so on). The Plans block came off `/roles`: it is the whole of the `/plans` route,
  which sits in the same nav, and it alone was 280px of the overflow.
- Sections that use the alt background now fill the window (`min-height: calc(100vh - 64px)`) and
  `/roles` centres its cards in that height, so a short page reads as a page and not a strip of
  cards with a white band under it.
- Measured page scroll at 650px tall, before -> after: `/platform` 152px -> 0 at 1366 and 1440;
  `/roles` 345px -> 0 at 1366, 327px -> 0 at 1440, 0 at 1280. `/plans`, `/faq`, `/how` and
  `/access` also measure 0. No type is smaller than 13px and nothing is hidden behind an ellipsis.
- Still over at 650px tall: `/pipeline` needs 357px of scroll. It was not in this cut and is the
  next piece of work.

Hosted demo (generations 56-59)
- Same cuts mirrored: colleges strip removed from the platform view, roles grid CSS, the short role
  lines, and the fill rule. Inside the File the role cards are narrower, so their descriptions wrap
  to two lines there instead of being cut off; the words are identical to the app.
- Verified on the live link at generation 59: `/platform` shows the heading and the three cards with
  no colleges strip, `/roles` shows five cards 3+2 with every sentence complete.
