# CIE — Content Intelligence Engine

> AI-powered content pipeline from source to social.

![React 18](https://img.shields.io/badge/React-18-61dafb?logo=react&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-%E2%89%A518.18-339933?logo=node.js&logoColor=white)
![Express](https://img.shields.io/badge/Express-4-000000?logo=express&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-13%2B-4169e1?logo=postgresql&logoColor=white)
![Plain CSS](https://img.shields.io/badge/CSS-plain-1572b6?logo=css3&logoColor=white)
![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)

CIE watches RSS and HTML sources, classifies and scores each item, drafts on-brand posts with **OpenAI, Anthropic
or Gemini**, quality-checks them, sends them through human review and **publishes them to Facebook Pages,
Instagram Business, LinkedIn and X** through each platform's official API. Each publish returns the real post URL.
Every draft also gets an auto-generated, platform-sized **poster image** (5 templates, AI-written hook).

This repository has two parts:

- **The website:** a landing page, the full documentation and a public **Pipeline Simulator** demo.
- **The app:** accounts, brands, sources, a review queue and OAuth connections, plus a background worker that
  publishes on schedule.

Built with **plain JavaScript, React 18 (Create React App), plain CSS, Express and PostgreSQL (`pg`, raw SQL)**.
It uses no TypeScript, Tailwind, ORM, or UI or animation libraries.

---

## Contents

- [Screenshots](#screenshots)
- [What's inside](#whats-inside)
- [Quick start](#quick-start)
- [Credential setup guide](#credential-setup-guide)
- [Connect accounts and make your first real post](#connect-accounts-and-make-your-first-real-post)
- [Posters and thumbnails](#posters-and-thumbnails)
- [Publishing and the worker](#publishing-and-the-worker)
- [Security and token safety](#security-and-token-safety)
- [API endpoints](#api-endpoints)
- [Scripts](#scripts)
- [Project structure](#project-structure)
- [Database schema](#database-schema)
- [Troubleshooting](#troubleshooting)

---

## Screenshots

| Dashboard | Review queue |
| --- | --- |
| ![Dashboard](docs/screenshots/app-dashboard.png) | ![Review queue](docs/screenshots/app-review.png) |

| Connections | Sources |
| --- | --- |
| ![Connections](docs/screenshots/app-connections.png) | ![Sources](docs/screenshots/app-sources.png) |

| Landing (dark) | Docs: status flow | Demo: Pipeline Simulator |
| --- | --- | --- |
| ![Landing page](docs/screenshots/landing.png) | ![Docs](docs/screenshots/docs.png) | ![Demo](docs/screenshots/demo.png) |

---

## What's inside

### Website (public)

| Page | What it shows |
| --- | --- |
| **Landing** (`/`) | Hero, the animated 8-step pipeline, feature grid, architecture tabs, platform cards |
| **Docs** (`/docs`) | Architecture, workflows, status flow, data model, API, AI system, jobs, publishing, business rules. **Ctrl/Cmd + K** opens search |
| **Demo** (`/demo`) | Seeded source items you can **Classify → Generate → Approve**, with a live event feed and a poster thumbnail after Generate. Uses simulated AI unless `DEMO_USE_REAL_AI=true` |

### App (sign-in required)

| Route | What you do there |
| --- | --- |
| `/register`, `/login` | Create an account (email and password; scrypt hashing; JWT session) |
| `/dashboard` | Create and manage brands: name, tone of voice, audience and AI provider |
| `/brands/:id/sources` | Add RSS/Atom feeds or web pages, fetch them, then **Classify** items and **Generate** drafts for chosen platforms |
| `/brands/:id/review` | Edit drafts, see QC results, preview the **poster** (template picker, **Regenerate Poster**, **Download Poster**), **Approve / Reject**, **Publish now** or **Schedule**. Refreshes every 5 s |
| `/brands/:id/connections` | **Connect** Meta, LinkedIn and X with OAuth. Shows the status of each connection; you can disconnect from here |
| `/brands/:id/results` | Published, failed and scheduled posts with **real post links**, every attempt and the raw platform response. Refreshes every 5 s |

Content status flow:

```
DRAFT ──► NEEDS_REVIEW ──► APPROVED ──► SCHEDULED ──► PUBLISHING ──► PUBLISHED
  │            │              │                            │
  └────────────┴──► REJECTED  └──► (publish now) ──────────┴──► FAILED
```

- A failed quality check sends a draft to `NEEDS_REVIEW`.
- Any edit to a draft sends it back to review.
- Only `APPROVED` content can be published.

---

## Quick start

### Prerequisites

- **Node.js ≥ 18.18** (tested on 20 and 24) and npm
- **PostgreSQL ≥ 13**

### Setup

```bash
# 1. Clone
git clone https://github.com/SalihRehman/cie-website.git
cd cie-website

# 2. Configure environment (the real .env is git-ignored)
cp .env.example .env

# 3. Generate the two required secrets and paste them into .env
node -e "console.log('JWT_SECRET=' + require('crypto').randomBytes(48).toString('base64url'))"
node -e "console.log('ENCRYPTION_KEY=' + require('crypto').randomBytes(32).toString('hex'))"
#    then set DATABASE_URL, e.g. postgresql://postgres:your_password@localhost:5432/cie_demo
#    and an AI key (GEMINI_API_KEY / OPENAI_API_KEY / ANTHROPIC_API_KEY) or AI_PROVIDER=simulated

# 4. Install root, server and client dependencies
npm run install:all

# 5. Create the database if it is missing, then apply the schema and demo seed (safe to re-run)
npm run db:setup

# 6. Start the API (:4000), the publishing worker and the React dev server (:3000)
npm run dev
```

Open <http://localhost:3000> and click **Get started** to register.

The API logs which features are configured at startup. You can also call `GET /api/health` to check.

- **Without OAuth credentials:** everything except connecting accounts works. Each connection card names the
  variables that are missing.
- **Without an AI key:** set `AI_PROVIDER=simulated`.

### Production-style run

```bash
npm run build     # builds client/build
npm start         # API on :4000, also serves the built client
npm run worker    # in a second process: the scheduled-publishing worker
```

If you would rather run a single process, set `RUN_WORKER_IN_API=true` to run the worker inside the API.

---

## Credential setup guide

Every value goes in the root `.env`; restart the API and worker after changing it.

**Easiest way:** run `npm run setup:connect`. It opens the Meta and LinkedIn developer pages, shows the redirect
URL to paste, asks for the keys in your terminal (secrets are hidden), checks them with the platform and saves
them to `.env`.

**Never paste these values into chats, issues or commits.**

### Core (required for the app)

| Variable | How to get it |
| --- | --- |
| `DATABASE_URL` | Your PostgreSQL connection string. `npm run db:setup` creates the database |
| `JWT_SECRET` | At least 32 random characters. See the command above |
| `ENCRYPTION_KEY` | Exactly 64 hex characters (32 bytes) for AES-256-GCM. See the command above. **If you change it, every stored token becomes unreadable and all accounts must be reconnected** |
| `APP_BASE_URL` / `FRONTEND_URL` | `http://localhost:4000` / `http://localhost:3000` locally; your public URLs in production |

### AI providers

Choose the default with `AI_PROVIDER` (`gemini`, `openai`, `anthropic` or `simulated`). Each brand can override it.
Only providers that have a key can be selected.

| Provider | Key | Where to get it | Default model (override) |
| --- | --- | --- | --- |
| Gemini | `GEMINI_API_KEY` | <https://aistudio.google.com/apikey> | `gemini-3.5-flash-lite` (`GEMINI_MODEL`) |
| OpenAI | `OPENAI_API_KEY` | <https://platform.openai.com/api-keys> | `gpt-4.1-mini` (`OPENAI_MODEL`) |
| Anthropic | `ANTHROPIC_API_KEY` | <https://platform.claude.com/settings/keys> | `claude-opus-5-5` (`ANTHROPIC_MODEL`) |

How failures are handled:

- If a provider call fails or returns invalid JSON (even after one repair attempt), CIE falls back to the
  simulated engine.
- The draft is then marked `NEEDS_REVIEW` with the reason, so nothing unchecked can be published.
- Anthropic calls use the official `@anthropic-ai/sdk`. They have server-side refusal fallbacks enabled
  (`fallbacks: "default"`).

### Meta: Facebook Pages + Instagram Business

1. Go to <https://developers.facebook.com/apps> → **Create app** → **Business**. Add the **Facebook Login for
   Business** product.
2. Under **Facebook Login → Settings**, add the **Valid OAuth Redirect URI**
   `http://localhost:4000/api/oauth/meta/callback`.
3. In **App settings → Basic**, copy the **App ID** to `META_APP_ID` and the **App Secret** to `META_APP_SECRET`.
4. Set `META_REDIRECT_URI` to the same callback URL.
5. CIE requests these permissions: `pages_show_list`, `pages_manage_posts`, `pages_read_engagement`,
   `instagram_basic`, `instagram_content_publish`, `business_management`.
6. If you created a Login for Business configuration, put its id in `META_CONFIG_ID`. It replaces the scope list.
7. Instagram must be a **Professional (Business or Creator) account linked to a Facebook Page**. CIE discovers it
   through that Page.

**Development mode:** only people with a role on the app (admins, developers, testers) can connect. Posting for
other users needs **App Review** for `pages_manage_posts` and `instagram_content_publish`, plus Business
Verification.

`META_GRAPH_VERSION` defaults to `v23.0`. Graph versions retire about two years after release, so check
<https://developers.facebook.com/docs/graph-api/changelog>.

### LinkedIn

1. Go to <https://www.linkedin.com/developers/apps> → **Create app**. It must be linked to a LinkedIn Page you
   administer.
2. On the **Products** tab, request **Sign In with LinkedIn using OpenID Connect** and **Share on LinkedIn**.
3. On the **Auth** tab, add the redirect URL `http://localhost:4000/api/oauth/linkedin/callback`.
4. Copy the **Client ID** to `LINKEDIN_CLIENT_ID` and the **Client Secret** to `LINKEDIN_CLIENT_SECRET`. Set
   `LINKEDIN_REDIRECT_URI`.
5. Scopes: `openid profile w_member_social`. Posts go to the connected member's profile.
6. Access tokens last about 60 days. LinkedIn issues refresh tokens only to approved partner apps. When a token
   expires, the card shows **Reconnect**.
7. `LINKEDIN_API_VERSION` (YYYYMM) defaults to three months before today. LinkedIn supports each version for
   about a year.

### X (Twitter)

1. Go to <https://developer.x.com/en/portal/dashboard>, open your Project's App, then **User authentication
   settings** → **Set up**.
2. Set **App permissions** to **Read and write**, and choose **Web App** (confidential client) or **Native App**
   (public client).
3. Add the **Callback URI** `http://localhost:4000/api/oauth/x/callback` and a website URL.
4. Copy the **OAuth 2.0 Client ID** to `X_CLIENT_ID`. If you chose Web App, also copy the **Client Secret** to
   `X_CLIENT_SECRET`; leave it empty for Native App. Set `X_REDIRECT_URI`.
5. Scopes: `tweet.read tweet.write users.read offline.access`. The OAuth flow uses PKCE (S256). Tokens refresh
   automatically, and each refresh issues a new refresh token.

Posting requires a paid API plan or pay-per-use credits. The plans and their monthly post limits change often;
check the current ones at <https://developer.x.com/en/portal/products> before you depend on a volume.

Before posting, CIE checks the 280-character limit using X's counting rules: links count as 23 characters and
wide characters count as 2.

---

## Connect accounts and make your first real post

1. Set the credentials for at least one platform (above), then restart with `npm run dev`.
2. Register at <http://localhost:3000/register> and create a brand on the dashboard.
3. Open **Connections** and click **Connect** on a platform. Approve access on the platform's consent screen;
   you are sent back with a confirmation toast.
   - Meta adds one connection per Facebook Page, plus one for each linked Instagram account.
4. Open **Sources** and add a feed, for example `https://feeds.bbci.co.uk/news/technology/rss.xml`. Click
   **Fetch**, then **Classify** an item, then **Generate** with the platforms you connected.
5. Open **Review** and edit the draft if needed.
   - Instagram requires a public HTTPS image URL; add it in the editor.
   - Click **Approve**.
6. Click **Publish now**. Choose an account if the brand has several for that platform.
   - Or use **Schedule** to pick a time; the worker publishes it.
7. Open **Results** to see the **View post** link to the live post and the raw response from the platform.

---

## Posters and thumbnails

Every generated draft gets a PNG poster sized for its platform, made by `server/lib/posterGenerator.js`. The
poster is an SVG template rendered to PNG with **sharp**; if sharp cannot load, CIE falls back to **node-canvas**
(`npm install canvas --prefix server`).

| Platform | Size |
| --- | --- |
| YouTube | 1280 × 720 |
| Instagram | 1080 × 1080 |
| LinkedIn | 1200 × 627 |
| X | 1200 × 675 |
| Facebook | 1200 × 630 |

| Template | Look |
| --- | --- |
| `bold` (Bold Headline) | Dark background, huge uppercase headline, one highlighted word |
| `gradient` (Gradient Split) | Diagonal two-tone gradient split with a bright headline |
| `glass` (Glass Card) | Frosted card over soft colour blobs |
| `stripe` (Stripe) | Breaking-news style with hazard stripes and a label bar |
| `minimal` (Minimal) | Light, editorial, lots of whitespace |

- **Headline:** the brand's AI provider writes a 4–8 word hook, once per generate request. Without AI, CIE uses
  the post's first sentence, trimmed to 8 words. You can also set a custom headline through the API.
- **Text never gets cut off:** the headline wraps inside safe margins and the font shrinks until it fits. Very long
  text ends with "…".
- **Template:** picked from the headline unless you choose one. Each poster also shows the brand monogram and the
  item's category.
- **Storage:** files are saved as `POSTER_DIR/{uuid}.png` (default `server/uploads/posters`, created
  automatically and git-ignored). They are served at `{APP_BASE_URL}/uploads/posters/{uuid}.png`; add
  `?download=1` to download the file. When a poster is regenerated, the old file is deleted.
- **Publishing:**
  - **Facebook:** the poster is uploaded as a photo post with the text as its caption (when no custom image URL
    is set).
  - **Instagram:** Instagram downloads the image itself, so the poster is only used when `APP_BASE_URL` is a
    public `https://` address. Otherwise, add an image URL.
  - **LinkedIn and X:** text only for now; download the poster to attach it by hand.

---

## Publishing and the worker

- **Worker:** `npm run worker` (`node jobs/worker.js`) runs with `node-cron` every 30 seconds (`WORKER_CRON`). It
  claims due jobs with `FOR UPDATE SKIP LOCKED`, so several worker processes can safely run at once.
- **Retries:** up to 3 attempts, with exponential backoff (1 min, 2 min, …, capped at 1 h, plus jitter). When a
  platform sends `Retry-After` or `x-rate-limit-reset`, CIE waits at least that long.
- **Errors that are not retried:**
  - Validation errors.
  - Revoked or expired tokens. These mark the connection `needs_reconnect`.
  - Timeouts. A timed-out request may still have posted, so it is recorded as `unknown_outcome` and never
    resent automatically. Check the platform, then republish by hand if needed.
- **Idempotency:** each piece of content can have only one live job (`SCHEDULED`, `PUBLISHING` or `PUBLISHED`) and
  one `SUCCESS` result. Both rules are enforced by unique database indexes. Duplicate requests return `409`.
- **Stuck jobs:** a job left in `PUBLISHING` for more than 10 minutes (for example after a crash) is marked
  `FAILED` with an explanation rather than retried.
- **Token refresh:** happens inside the worker under a row lock. Disconnecting an account cancels its scheduled
  jobs.
- **Audit:** every attempt is written to `publish_results`, with the raw platform response, and to `audit_log`.
  Tokens and secrets are removed from audit payloads.

| Platform | How CIE posts | Post URL |
| --- | --- | --- |
| Facebook Page | `POST /{page-id}/feed` (with `link` if a media URL is set) | `https://www.facebook.com/{page-id}/posts/{post-id}` |
| Instagram | Create a container, poll until `FINISHED`, then `media_publish`. Single image only | The `permalink` from the Graph API |
| LinkedIn | `POST /rest/posts` (versioned API) | `https://www.linkedin.com/feed/update/{urn}/` |
| X | `POST /2/tweets` | `https://x.com/{username}/status/{id}` |

---

## Security and token safety

- **Tokens are encrypted at rest** with AES-256-GCM (random IV per value, authentication tag checked on read).
  - They are decrypted only in memory, just before an API call.
  - They are never logged, never written to the audit log and never returned to the browser. The connections
    API returns only metadata.
- **OAuth:**
  - A random `state` value protects against CSRF. It is stored server-side, single-use and expires after
    15 minutes.
  - X also uses PKCE; the `code_verifier` is stored encrypted.
- **Accounts:**
  - Passwords are hashed with scrypt; sessions use JWT (HS256).
  - Login and register are rate-limited.
  - Every app endpoint is scoped to the signed-in user. Another user's rows return `404`.
- **Source fetching** is guarded against SSRF:
  - Private and loopback addresses are blocked, and redirects are checked one by one.
  - Responses are capped at 2 MB.
- **Secrets stay out of git:** `.env` is git-ignored and `.env.example` contains placeholders only.
- **Errors** are always JSON in the form `{ "error": "...", "details": ... }`.

---

## API endpoints

Base URL `http://localhost:4000`; the dev client proxies `/api`. 🔒 = needs `Authorization: Bearer <jwt>`.

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/health` | DB status, configured features, demo AI mode |
| `POST` | `/api/auth/register` | `{ email, password }` → `{ token, user }` |
| `POST` | `/api/auth/login` | `{ email, password }` → `{ token, user }` |
| `GET` | `/api/auth/me` 🔒 | Current user |
| `GET` | `/api/ai/providers` 🔒 | Providers and whether each is configured |
| `GET` `POST` | `/api/brands` 🔒 | List / create brands |
| `PATCH` `DELETE` | `/api/brands/:id` 🔒 | Update / delete a brand |
| `GET` `POST` | `/api/brands/:brandId/sources` 🔒 | List / add sources (`{ type: rss\|html, url, name }`) |
| `POST` | `/api/sources/:id/fetch` 🔒 | Fetch a source now (dedupes by URL) |
| `DELETE` | `/api/sources/:id` 🔒 | Remove a source |
| `GET` | `/api/brands/:brandId/source-items` 🔒 | The brand's items |
| `GET` | `/api/brands/:brandId/generated-contents` 🔒 | Drafts with their latest job and post URL |
| `POST` | `/api/source-items/:id/classify` | Classify + relevance. Brand items 🔒, demo items public |
| `POST` | `/api/source-items/:id/generate` | `{ platforms: [...], media_url?, poster_template?, poster? }` (or the demo's `{ platform }`). Creates a poster per draft unless `poster: false` |
| `POST` | `/api/generated-contents/:id/poster` | `{ template?, regenerate?, headline? }`. Creates or changes the poster: a template change keeps the headline; `regenerate: true` writes a new hook. 201 when a new image is made, 200 if nothing changed (brand content 🔒) |
| `GET` | `/api/posters` 🔒 | Your posters (`?brandId`, `?limit`) plus the template list and platform sizes |
| `GET` | `/uploads/posters/:file` | The PNG file (`?download=1` to download it) |
| `PATCH` | `/api/generated-contents/:id` 🔒 | Edit `body` / `media_url`; re-runs checks, back to review |
| `POST` | `/api/generated-contents/:id/approve` | Approve (brand content 🔒) |
| `POST` | `/api/generated-contents/:id/reject` 🔒 | Reject |
| `GET` | `/api/oauth/status` 🔒 | Which platforms are configured (and which variables are missing) |
| `GET` | `/api/oauth/:platform/connect?brandId=` 🔒 | `{ url }` for the consent screen (`meta`, `linkedin`, `x`) |
| `GET` | `/api/oauth/:platform/callback` | Platform redirect target; checks `state`, stores encrypted tokens |
| `GET` | `/api/brands/:brandId/connections` 🔒 | Connections (metadata and status only) |
| `DELETE` | `/api/connections/:id` 🔒 | Disconnect (cancels its scheduled jobs) |
| `POST` | `/api/generated-contents/:id/publish-now` 🔒 | `{ connection_id? }` → 201 published / 202 retry scheduled / 409 / 422 / 502 |
| `POST` | `/api/generated-contents/:id/schedule` 🔒 | `{ scheduled_at, connection_id? }` |
| `POST` | `/api/publish-jobs/:id/cancel` 🔒 | Cancel a scheduled job |
| `GET` | `/api/publish-jobs` 🔒 | Jobs (`?brandId`, `?status`) |
| `GET` | `/api/publish-results` 🔒 | Attempts with raw responses (`?brandId`) |
| `GET` | `/api/source-items`, `/api/generated-contents`, `/api/pipeline-events` | Public demo data |

---

## Scripts

| Where | Script | Description |
| --- | --- | --- |
| root | `npm run install:all` | Install root, `server/` and `client/` dependencies |
| root | `npm run db:setup` | Create the DB if needed, migrate the schema (idempotent) and reseed the demo rows. Keeps app data |
| root | `npm run setup:connect` | Guided Meta + LinkedIn key setup: checks the keys and writes them to `.env` |
| root | `npm run db:reset` | **Drop all tables**, then set up again from scratch |
| root | `npm run dev` | API (watch mode), worker and CRA dev server together |
| root | `npm run server` / `worker` / `client` | Start one part only |
| root | `npm run build` / `npm start` | Build the client / start the API (serves `client/build`) |
| server | `npm run worker` | `node jobs/worker.js`: the publishing worker |

---

## Project structure

```
cie-website/
├── .env.example                  # every variable, with placeholders
├── server/
│   ├── index.js                  # Express app, CORS, security headers, health, static client
│   ├── auth.js · crypto.js       # JWT + scrypt · AES-256-GCM token encryption
│   ├── adapters/                 # meta.js, linkedin.js, x.js: OAuth + publishing, errors.js
│   ├── ai/                       # factory.js, openai.js, anthropic.js, gemini.js, prompts.js
│   ├── services/                 # contentService, monitor (RSS/HTML), tokenService, publishWorker, posterService
│   ├── jobs/                     # worker.js (node-cron), inProcessWorker.js
│   ├── uploads/posters/          # generated PNGs (runtime, git-ignored)
│   ├── lib/                      # posterGenerator (sharp + SVG templates), httpClient, safeFetch, audit, access, platformRules,
│   │                             # rateLimit, http, simulatedAi
│   ├── routes/                   # auth, brands, oauth, publish, posters, sourceItems, generatedContents, events
│   └── db/                       # schema.sql (idempotent), seed.sql, reset.sql, setup.js
├── client/src/
│   ├── api/client.js             # fetch wrapper with JWT
│   ├── hooks/                    # useAuth, usePolling, useTheme, useToast, …
│   ├── components/               # AuthGuard, BrandShell, ConnectionCard, PosterPanel, PublishStatus, Navbar, …
│   ├── pages/                    # Landing, Docs, Demo, Login, Register, Dashboard,
│   │                             # Sources, Review, Connections, Results
│   └── styles/                   # theme, global, components, animations, app.css
└── .github/workflows/ci.yml      # client build + API smoke tests on Postgres 16
```

---

## Database schema

| Table | Purpose |
| --- | --- |
| `users` | Email and scrypt password hash |
| `brands` | Owned by a user. Name, tone, audience, `ai_provider` |
| `sources` | RSS/HTML sources per brand, with last-fetch status |
| `source_items` | Discovered items. `brand_id IS NULL` marks the public demo rows. Unique by (brand, url) |
| `generated_contents` | Drafts: platform, body, `media_url`, status, QC score and details, AI provider and model, `poster_url`, `poster_template`, `poster_metadata` (file, size, headline and its source) |
| `platform_connections` | One row per account: **encrypted** access and refresh tokens, expiry, scopes, `needs_reconnect` |
| `publish_jobs` | Scheduled or immediate jobs: attempts, `next_attempt_at`, lock, status |
| `publish_results` | One row per attempt: success flag, post id and URL, raw response, error |
| `oauth_states` | Single-use CSRF state and the encrypted PKCE verifier (15-minute TTL) |
| `audit_log` | Who did what, with token-free payloads |
| `pipeline_events` | The pipeline event feed (demo + brands) |

---

## Troubleshooting

- **"Sign-in is not configured" (503 on register or login):** set `JWT_SECRET` (at least 32 characters) and
  `ENCRYPTION_KEY` (64 hex characters).
- **A connection card lists missing variables:** add those variables to `.env` and restart.
- **Meta `redirect_uri` error / LinkedIn "redirect_uri does not match" / X "Something went wrong":** the redirect
  URI must match the app's settings exactly (scheme, host, port, path).
- **Card shows "Reconnect":** the token expired or was revoked. Click **Reconnect**.
- **Instagram publish fails with a media error:** the image must be a public HTTPS JPEG that Meta can download.
- **X returns 402 or 403 on publish:** your X plan has no write access or has run out of credits.
- **Gemini "model is no longer available":** Google retires models often. Set `GEMINI_MODEL` to a current one from
  <https://ai.google.dev/gemini-api/docs/models>.
- **"Can't reach the demo API":** start PostgreSQL, check `DATABASE_URL`, then run `npm run db:setup`.
- **Posters fail with "No image renderer available":** run `npm install --prefix server` so sharp is installed.
  On unusual platforms, `npm install canvas --prefix server` adds the fallback renderer.
- **Poster text shows boxes instead of letters:** the server has no fonts installed. On Linux, install
  `fonts-dejavu-core` or `fonts-liberation`.
- **Port in use:** change `PORT`. If you do, also update `proxy` in `client/package.json` and the redirect URIs.

---

## License

[MIT](LICENSE)
