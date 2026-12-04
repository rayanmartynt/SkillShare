# SkillShare

SkillShare is organized as two independent projects:

- `frontend/` — React, TypeScript, and Vite application.
- `backend/` — Express API, PostgreSQL access, and SQL migrations.

The root `package.json` is only a workspace runner for both projects.

## Requirements

- Node.js 20+
- PostgreSQL 15+

## Setup

1. Make sure a PostgreSQL server is installed and running. pgAdmin is the admin interface; it connects to the server.
2. In pgAdmin, connect to your server and confirm the database name and login role. Create the database if needed.
3. Copy `backend/.env.example` to `backend/.env`. Set `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, and `DB_PASSWORD` to the values used by pgAdmin.

   ```powershell
   DB_HOST=localhost
   DB_PORT=5432
   DB_NAME=SkillShare
   DB_USER=Rayan
   DB_PASSWORD=your_password
   ```

   Replace values to match your actual pgAdmin server. Keep `backend/.env` private; it is ignored by Git.
4. Set `SECRET_KEY` in `backend/.env` to a random secret of at least 32 characters.
5. Install workspace dependencies from the repository root:

   ```powershell
   npm.cmd install
   ```

   If PowerShell cannot find `npm.cmd` but Node.js is installed in its default location, add it to the current session's path first:

   ```powershell
   $env:Path = "C:\Program Files\nodejs;$env:Path"
   ```

6. Apply the schema to the selected database:

   ```powershell
   npm.cmd run db:migrate
   ```

   The migration runner connects using the `DB_*` settings. You can then refresh the database in pgAdmin and inspect its tables. Prefer the migration command so it records applied migrations.
7. Start both projects from the root:

   ```powershell
   npm.cmd run dev
   ```

Open `http://localhost:5173`. Vite proxies `/api` requests to the backend at `http://localhost:3001`.

## Creator marketplace development checkout

In development, paid creator courses and digital or printed developer books use a local checkout and do not require payment-provider credentials or seller payout setup. The checkout previews card, Orange Money, and Afrimoney choices, but completing a development checkout is simulated: no payment is collected and no payout is sent. In production, buyers choose card or a mobile-money provider; mobile payments are restricted to the entered payer number and are confirmed by a signed Monime webhook before course access or book delivery is granted. Seller name and payout number are read-only order details; Monime collects payment and pays the seller after confirmation. Configure `MONIME_ORANGE_MONEY_PROVIDER_ID` and `MONIME_AFRIMONEY_PROVIDER_ID` using the provider IDs enabled for your Monime Space. This mode is enabled automatically outside production and is forcibly disabled when `NODE_ENV=production`.

Apply migrations with `npm.cmd run db:migrate` before using marketplace APIs. A real payment provider and verified payment confirmation must be implemented and configured before accepting real purchases in production.

Course videos (MP4/WebM, up to 100 MB), book files (PDF/EPUB, up to 25 MB), and private message attachments are stored under `backend/private-media/` and are served only to authorized users; back up this directory along with `backend/uploads/` and PostgreSQL. Message attachments support JPEG, PNG, GIF, and WebP images (up to 10 MB), MP4/WebM videos (up to 100 MB), and PDF/DOCX documents (up to 25 MB). Local filesystem storage is suitable for development, not a multi-instance production deployment. Configure durable private object storage and payment confirmation before public launch.

Members can publish portfolio projects from the Projects section with an uploaded cover image, summary, repository link, or live demo. Projects are shown on their public profile. Other members can open profiles from people search, suggestions, project bylines, and the global search, then start a direct conversation. Email addresses and private account information are not included in public profiles.

New accounts can browse and learn while identity verification is pending, but buying, publishing courses, and listing books require admin approval. Members upload a passport, driver-license, or national-ID image/PDF from Profile. Files are stored in the backend's private `private-media/kyc/` directory and can only be viewed through an authenticated admin endpoint; they are not served from the public uploads directory or included in public profile data. The Admin dashboard lists users, reviews identity submissions, and approves/rejects new course and book listings. Use private, access-controlled storage and define a retention/deletion policy before deploying with real identity documents; back up this private directory only to an appropriately protected location.

To grant the first administrator, create and sign in to that account, then run this one-time statement against the configured PostgreSQL database using pgAdmin or `psql` (replace the email with the exact admin account):

```sql
UPDATE profiles
SET role = 'admin', updated_at = now()
FROM users
WHERE profiles.user_id = users.id
  AND lower(users.email) = lower('admin@example.com');
```

Reload SkillShare after the update to load the administrator role. Do not grant admin access solely by an email allowlist: this project does not currently verify email ownership at signup.

Administrator accounts open a dedicated admin console instead of the learner dashboard. Their profiles and authored content are excluded from member search, public profiles, feeds, course and book listings, community/project listings, social connections, and direct conversations. Account details remain available only through the admin-only user review API.

## Run a project independently

```powershell
npm.cmd run dev --workspace frontend
npm.cmd run dev --workspace backend
```

The backend loads its environment from `backend/.env`. The frontend has no database credentials; all database access stays server-side.

To confirm the API can reach PostgreSQL, open `http://localhost:3001/api/health` after starting the backend. A successful response includes `"database":"connected"`.

## Build and checks

```powershell
npm.cmd run build
npm.cmd run lint
```

## Backend API

- `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`
- `GET /api/courses`, `GET /api/courses/:slug`, `POST /api/courses`, `PATCH /api/courses/:id`
- `POST /api/courses/:id/modules`, `POST /api/modules/:id/lessons`, `GET /api/lessons/:id`
- `POST /api/lessons/:id/complete`, `GET /api/me/courses`
- `POST /api/courses/:id/enroll`, `GET /api/me/enrollments`
- `GET /api/communities`, `POST /api/communities`, `POST /api/communities/:id/join`
- `GET /api/communities/:id/members`, `PATCH /api/communities/:communityId/members/:memberId/role`
- `GET /api/posts`, `POST /api/posts`, comments and reactions
- `GET /api/projects`, `POST /api/projects`, `PATCH /api/projects/:id`, `DELETE /api/projects/:id`
- `GET /api/me/notifications`, `PUT /api/me/profile`, `PUT /api/me/password`
- Direct conversations and messages, private attachment upload/download at `POST /api/conversations/:id/attachments` and `GET /api/conversations/:id/attachments/:attachmentId`, public-profile lookup, and authenticated local image uploads at `/api/uploads/images`
- Public member profiles at `GET /api/people/:username`, including profile details, skills, follower counts, and portfolio projects
- `GET /api/roadmaps`, `POST /api/lessons/:id/exercises`
- Creator marketplace, books, private course media, seller payout profiles, and Monime checkout/webhook at `/api/marketplace/*`, `/api/books/*`, `/api/videos/:id`, `/api/me/payout-profile`, and `/api/monime/*`
- `GET /api/health`

Authentication uses rate-limited password hashing and a short-lived JWT in an HttpOnly, SameSite cookie. PostgreSQL credentials and the signing key remain server-only.
Socket.IO broadcasts notifications about persisted course and lesson content, enrollment, community membership, posts, comments, reactions, follows, projects, and private messages/notifications. The frontend invalidates affected PostgreSQL queries on these events; message contents are never broadcast.

## Current status

The migrations add complete courses for HTML, CSS, JavaScript, React, Vue, Java, Python, C, C++, and SQL, along with courses on web foundations, Git, TypeScript, and frontend quality. Java and Python courses include their Spring Boot and FastAPI backend content; the complete JavaScript course includes browser programming, Node.js, tooling, and a full-stack project. CSS is a single complete course, while React and Vue remain separate framework courses. The Frontend Developer, Backend Developer, and Full-Stack Developer roadmaps organize these as ordered foundations and selectable technology tracks instead of splitting each language into separate beginner and intermediate courses. Every lesson topic has a four-question quiz; learners must answer all four correctly to complete the topic and earn its XP. New lessons created by course authors also receive a four-question topic quiz automatically. HTML, CSS, and plain JavaScript examples run in a sandboxed browser preview. Framework, server-side, compiled-language, and SQL examples show sample output; user-submitted code is not executed on the server. Existing database records are left intact. Course authoring and lesson progress, public communities and membership, post comments/reactions, projects and feedback, account editing, notifications, and local image uploads use PostgreSQL. Uploaded images live in `backend/uploads/`; back up that folder alongside the database.

Direct messaging uses the signed-in user's existing account; starting or sending a chat does not require a separate password or browser encryption key. Message contents are stored as plaintext in PostgreSQL and attachments are stored as private files; neither is **end-to-end encrypted**. Do not use this chat for sensitive communications. Messages support image, video, PDF, and DOCX attachments. Voice/video calls use browser WebRTC and require microphone/camera permission on a secure HTTPS origin; mobile browsers block media access from the local HTTP development address. If a call is opened from an in-app browser, open SkillShare in Safari or Chrome and allow microphone/camera access. Missed calls are saved in the conversation with a call-back action, including when the recipient is offline. Message authors can reply to messages, edit their own text messages for five minutes after sending, and delete their own messages for everyone in the conversation. Messages created with the previous encrypted format cannot be recovered because their browser-only private keys are unavailable; the migration replaces them with an explanatory placeholder.

Email-based password recovery, OAuth, and production email delivery are not configured. Monime integration requires private server configuration and test-space validation before production use. Local image uploads are limited to JPEG, PNG, GIF, and WebP files up to 5 MB. Community owners can manage member roles and assign moderators/admins; moderators and admins can review posts awaiting approval. These features need a production threat review, backup plan, durable private media storage, and deployment configuration before public launch.
