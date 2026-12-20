# CIE — Content Intelligence Engine · Website

> AI-powered content pipeline from source to social.

![React 18](https://img.shields.io/badge/React-18-61dafb?logo=react&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-%E2%89%A518.18-339933?logo=node.js&logoColor=white)
![Express](https://img.shields.io/badge/Express-4-000000?logo=express&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-13%2B-4169e1?logo=postgresql&logoColor=white)
![Plain CSS](https://img.shields.io/badge/CSS-plain-1572b6?logo=css3&logoColor=white)
![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)

A marketing and documentation website for **CIE (Content Intelligence Engine)**. It includes an interactive
**Pipeline Simulator** backed by PostgreSQL. CIE monitors RSS and HTML sources, classifies and scores
content, drafts on-brand posts with OpenAI, Anthropic or Gemini, runs rubric-based quality checks, routes drafts
through human review, and publishes to Meta, LinkedIn and X.

The site is built with **plain JavaScript, React 18 (Create React App), plain CSS, Express and PostgreSQL
(`pg`, raw SQL)**. It uses no TypeScript, Tailwind, ORM, or UI/animation libraries.

---

## Screenshots

| Landing (dark) | Features (bento) |
| --- | --- |
| ![Landing page](docs/screenshots/landing.png) | ![Features](docs/screenshots/features.png) |

| Docs: status flow | Demo: Pipeline Simulator |
| --- | --- |
| ![Docs](docs/screenshots/docs.png) | ![Demo](docs/screenshots/demo.png) |

<p align="center"><img src="docs/screenshots/mobile.png" alt="Mobile landing page" width="260"></p>

---

## What's inside

| Page | What it shows |
| --- | --- |
| **Landing** (`/`) | Aurora hero with count-up stats and a live mock pipeline, the animated 8-step pipeline (Monitor → Extract → Classify → Relevance → Strategy → Generate → QC → Publish), bento feature grid, interactive architecture tabs, data-flow strip, platform cards and CTA footer |
| **Docs** (`/docs`) | Tabbed and sidebar reference: Architecture, Workflows, Status Flow (SVG state diagram), Database Models, API Reference, Auth & Multi-Tenancy, AI System, Brand Context, Background Jobs, Publishing, Business Rules, Limitations, Configuration, Knowledge Map. Includes scroll-spy, collapsible groups, code blocks with copy and **Ctrl/Cmd + K** search |
| **Demo** (`/demo`) | **Demo — simulated AI.** Source items loaded from PostgreSQL. You can **Classify** (NEW → CLASSIFIED), **Generate** a platform draft (runs a simulated rubric QC) and **Approve** (→ APPROVED). Includes a live `pipeline_events` feed (5 s polling), a details drawer, toasts and skeleton loaders |

Frontend features include dark/light theme (persisted), glassmorphism, IntersectionObserver scroll reveals,
stagger animations, SVG stroke-dash connectors, a scroll progress bar, back-to-top, ripple and magnetic buttons,
a cursor glow, route-level `React.lazy` code splitting, page fade transitions, `prefers-reduced-motion` support,
a focus trap in dialogs, keyboard-navigable tabs and palette, and responsive breakpoints at 640 / 1024 / 1440 px.

---

## Prerequisites

- **Node.js ≥ 18.18** (tested on Node 20 and 24) and npm
- **PostgreSQL ≥ 13** running locally (or any reachable instance)

---

## Setup

```bash
# 1. Clone
git clone https://github.com/<user>/cie-website.git
cd cie-website

# 2. Configure environment
cp .env.example .env
#    then edit DATABASE_URL, e.g.
#    DATABASE_URL=postgresql://postgres:your_password@localhost:5432/cie_demo

# 3. Install root, server and client dependencies
npm run install:all

# 4. Create the database (if missing), schema and seed data
npm run db:setup

# 5. Start API (http://localhost:4000) + React dev server (http://localhost:3000)
npm run dev
```

Open <http://localhost:3000>. `npm run db:setup` is safe to re-run: it resets the demo data.

### Production-style run

```bash
npm run build   # builds client/build
npm start       # Express serves the API and the built client on http://localhost:4000
```

---

## Scripts

| Where | Script | Description |
| --- | --- | --- |
| root | `npm run install:all` | Install root, `server/` and `client/` dependencies |
| root | `npm run db:setup` | Run `server/db/setup.js` (create DB if needed, apply `schema.sql` + `seed.sql`) |
| root | `npm run dev` | API (`node --watch`) and CRA dev server together via `concurrently` |
| root | `npm run server` / `npm run client` | Start one side only |
| root | `npm run build` | Production build of the React client |
| root | `npm start` | Start the API (also serves `client/build` if present) |
| server | `npm run dev` / `npm start` / `npm run setup` | Watch mode / start / DB setup |
| client | `npm start` / `npm run build` | CRA dev server / production build |

---

## API endpoints

Base URL: `http://localhost:4000`. All responses are JSON. The client dev server proxies `/api` to it.

| Method | Path | Description | Success | Errors |
| --- | --- | --- | --- | --- |
| `GET` | `/api/health` | API + database status and row counts | 200 | 503 if DB unreachable |
| `GET` | `/api/source-items` | Source items with their generated drafts (`?status=NEW\|CLASSIFIED\|GENERATED\|APPROVED`) | 200 | 400 bad filter |
| `POST` | `/api/source-items/:id/classify` | Simulated classification + relevance; `NEW → CLASSIFIED` | 200 | 400, 404, 409 if not NEW |
| `POST` | `/api/source-items/:id/generate` | Body `{ "platform": "linkedin" \| "x" \| "facebook" \| "instagram" }`; creates a draft and runs QC (fail → `NEEDS_REVIEW`) | 201 | 400, 404, 409 if still NEW |
| `POST` | `/api/generated-contents/:id/approve` | `DRAFT \| NEEDS_REVIEW → APPROVED` (source item → APPROVED) | 200 | 400, 404, 409 |
| `GET` | `/api/generated-contents` | Latest drafts (`?limit`) | 200 | |
| `GET` | `/api/pipeline-events` | Event feed, newest first (`?limit=1..200`, `?since_id`) | 200 | 400 |

All queries are parameterized. State changes run inside transactions with row locks (`SELECT … FOR UPDATE`) and
write a `pipeline_events` row.

### Simulated AI rules (no provider calls)

- **Classify:** keyword scoring against predefined categories, plus a deterministic relevance score.
- **Generate:** template drafts per platform. **X drafts are hard-limited to 280 characters.**
- **QC rubric:** character limit, relevance ≥ 0.60, hashtags, call to action, media. **Instagram requires media**
  (the demo never attaches any), so Instagram drafts always go to `NEEDS_REVIEW`. **Failed QC → `NEEDS_REVIEW`.**

---

## Project structure

```
cie-website/
├── README.md
├── package.json              # root scripts (install:all, db:setup, dev, build, start)
├── .env.example
├── .gitignore
├── LICENSE
├── docs/screenshots/         # README images
├── server/
│   ├── package.json
│   ├── index.js              # Express app, CORS, health, errors, static client build
│   ├── db.js                 # pg Pool + transaction helper
│   ├── lib/
│   │   ├── http.js           # HttpError, id parsing, async handler, event logger
│   │   └── simulatedAi.js    # deterministic classify / generate / QC
│   ├── routes/
│   │   ├── sourceItems.js
│   │   ├── generatedContents.js
│   │   └── events.js
│   └── db/
│       ├── setup.js
│       ├── schema.sql
│       └── seed.sql
├── client/
│   ├── package.json          # CRA (react-scripts), proxy → :4000
│   ├── public/
│   │   ├── index.html
│   │   └── favicon.svg
│   └── src/
│       ├── index.js
│       ├── App.jsx
│       ├── index.css
│       ├── styles/           # theme.css, global.css, components.css, animations.css
│       ├── hooks/            # useScrollReveal, useScrollSpy, useTheme, useToast, useCountUp
│       ├── components/       # Navbar, Footer, Hero, FeatureCard, PipelineDiagram, ArchitectureCards,
│       │                     # DocsSidebar, DocsSection, CodeBlock, ThemeToggle, StatusBadge, EventFeed,
│       │                     # Toast, Modal, Skeleton, ScrollProgress, BackToTop, CommandPalette,
│       │                     # AnimatedCounter, RevealOnScroll, Icon
│       ├── pages/            # LandingPage, DocsPage, DemoPage
│       ├── utils/            # api.js, format.js
│       └── data/content.js   # all site + documentation copy
└── .github/workflows/ci.yml  # install + client build, API smoke test on Postgres 16
```

### Database schema

| Table | Columns |
| --- | --- |
| `source_items` | `id, title, url, source_name, content, status, category, relevance_score, created_at, updated_at` |
| `generated_contents` | `id, source_item_id → source_items, platform, body, status, qc_score, qc_passed, created_at, updated_at` |
| `pipeline_events` | `id, source_item_id → source_items, event_type, payload JSONB, created_at` |

The seed has 10 source items across all statuses (4 NEW, 2 CLASSIFIED, 2 GENERATED, 2 APPROVED), 6 drafts and
32 events. All sources are fictional and URLs use `example.com`.

---

## Troubleshooting

- **Demo shows "Can't reach the demo API":** start PostgreSQL, check `DATABASE_URL` in `.env`, then run
  `npm run db:setup` and `npm run dev`.
- **`password authentication failed`:** fix the user and password in `DATABASE_URL`.
- **Port in use:** change `PORT` in `.env`. If you change it, update `proxy` in `client/package.json` too.

---

## License

[MIT](LICENSE)
