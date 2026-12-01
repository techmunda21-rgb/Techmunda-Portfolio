# TechMunda Website

The website for **TechMunda**, an AI-first technology partner for startups and enterprises: a marketing homepage, a careers board where candidates apply with their CV, and a private hiring admin.

- **Live:** https://www.techmunda.co.in (Vercel preview: https://techmunda-portfolio.vercel.app)
- **Stack:** plain HTML/CSS/JS front end, Node.js + Express API, SQLite, Nodemailer

## Features

**Homepage** (`index.html`)
- Services 01–10, including Logistics & Import-Export CRM and School & College ERP
- How-we-work process, case studies, tech stack, about and contact sections
- Contact form that saves inquiries through `POST /api/inquiries`
- Rule-based chat assistant that runs entirely in the browser (no API key)

**Careers** (`/careers`)
- 9 open roles, defined in [`lib/jobsCatalog.js`](lib/jobsCatalog.js) and published automatically when the server starts
- One page per role with an application form: name, email, phone, location, experience, portfolio/LinkedIn, cover note, CV (PDF/DOCX) and privacy consent
- Each application is emailed to the hiring inbox with **every detail and the CV attached**; replying goes straight to the candidate, who also gets a confirmation email
- Spam honeypot, per-IP rate limiting and duplicate-application checks

**Hiring admin** (`/admin/login`, `/admin/hiring`)
- Manage jobs (draft, publish, pause, close), review applications, change status, add notes, download CVs, export
- Inquiries from the contact form are also admin-only (`GET /api/inquiries`)

## Project structure

```
index.html            Homepage (styles and scripts inline)
privacy.html          Privacy page
careers/              Careers list, role page and shared JS/CSS
admin/                Hiring admin pages
assets/               Logo and images
app.js                Express app (API routes + static pages)
server.js             Local server entry point
api/index.js          Vercel serverless entry point
.netlify/functions/   Netlify serverless entry point
db.js                 SQLite schema and queries
lib/                  Config, auth, email, storage, validation, job catalog
routes/               API routes: careers, auth, admin
scripts/              create-admin.js
tests/                node:test + supertest suites
```

## Run locally

Requires Node.js 18 or newer.

```powershell
npm install
npm start
```

Open http://localhost:3000. The SQLite database (`techmunda.db`) and uploaded CVs (`uploads/cvs/`) are created automatically and are git-ignored.

Create the first hiring admin (there is no public sign-up):

```powershell
npm run create-admin -- --username hireadmin --password "a-long-strong-password"
```

## Configuration

All settings come from environment variables; see [`.env.example`](.env.example). The server does not load a `.env` file itself, so set them in your shell locally or in the Vercel dashboard (Project → Settings → Environment Variables).

| Variable | Purpose |
|---|---|
| `SESSION_SECRET` | Signs admin sessions. **Required in production**; without it a random secret is used and admin logins reset on every restart. |
| `HIRING_NOTIFY_EMAIL` | Inbox that receives applications (default `Techmunda21@gmail.com`). |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | Outgoing email. For Gmail use `smtp.gmail.com`, port `587`, and an [App Password](https://myaccount.google.com/apppasswords) as `SMTP_PASS`. **Applications are not emailed until these are set.** |
| `SITE_URL` | Public site address used in emails. |
| `DB_PATH`, `UPLOAD_DIR`, `MAX_CV_BYTES` | Optional storage overrides. |

## Tests

```powershell
npm test
npm run lint
```

Tests cover the careers flow, the application email (with a fake mail transport, so nothing is sent), admin-only access to inquiries and applications, and that the database, source and data files are never served.

## Deploy (Vercel)

The project is deployed with the Vercel CLI from this folder:

```powershell
npx vercel login
npx vercel deploy --prod
```

- [`vercel.json`](vercel.json) serves the static pages and routes `/api/*` to `api/index.js`.
- [`.vercelignore`](.vercelignore) keeps the database, spreadsheets, `.env` files and uploads out of every upload; keep it that way.
- On Vercel the database and CV uploads live in `/tmp`, which is **temporary**. The application email is the durable record of each application, and contact-form inquiries can be lost between restarts. Move to a hosted database (e.g. Postgres) if you need to keep them.
- CVs are limited to 4 MB on Vercel because of its 4.5 MB request limit.
- **Domain:** point `techmunda.co.in` at Vercel with an `A @ 76.76.21.21` record and a `CNAME www cname.vercel-dns.com` record at the registrar.

## Security notes

- Never commit `.env` files, `*.db` or lead/customer spreadsheets; they are git-ignored and Vercel-ignored.
- The Node server only serves public folders (`assets/`, `careers/`, `admin/`) and public pages, never the project root.
- Admin routes and CV downloads require a signed admin session; CVs are never served as static files.
