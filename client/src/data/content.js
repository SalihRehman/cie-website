/**
 * All site copy and documentation content for CIE — Content Intelligence Engine.
 * Source: "CIE Technical Knowledge Extraction" (architecture, workflows, data
 * models and configuration). Nothing here describes features beyond that.
 *
 * Inline formatting supported by DocsSection: `code` and **bold**.
 */

/* --------------------------------------------------------------------------
 * Landing page
 * ------------------------------------------------------------------------ */

export const LANDING_NAV = [
  { id: 'pipeline', label: 'How it works' },
  { id: 'features', label: 'Features' },
  { id: 'architecture', label: 'Architecture' },
  { id: 'platforms', label: 'Platforms' },
];

export const HERO_STATS = [
  { end: 8, suffix: '', label: 'Pipeline stages' },
  { end: 3, suffix: '', label: 'AI providers' },
  { end: 3, suffix: '', label: 'Publishing platforms' },
  { end: 6, suffix: '', label: 'Content states' },
];

export const PIPELINE_STEPS = [
  {
    id: 'monitor',
    title: 'Monitor',
    icon: 'radar',
    short: 'Poll RSS & HTML sources',
    detail: 'Celery beat schedules `monitoring.py`, which checks configured RSS and HTML feeds for new material.',
    model: 'Source monitoring',
    file: 'app/workers/monitoring.py',
  },
  {
    id: 'extract',
    title: 'Extract',
    icon: 'file',
    short: 'Structure into SourceItems',
    detail: 'New entries are extracted and stored as `SourceItem` records: the structured input for every later stage.',
    model: 'SourceItem',
    file: 'app/models/source.py',
  },
  {
    id: 'classify',
    title: 'Classify',
    icon: 'tag',
    short: 'Map to predefined categories',
    detail: 'Classification prompts map content to predefined categories through `ClassificationService`.',
    model: 'ClassificationResult',
    file: 'app/services/classification_service',
  },
  {
    id: 'relevance',
    title: 'Relevance',
    icon: 'target',
    short: 'Score what matters',
    detail: 'The relevance service scores each item against the brand and records a `RelevanceDecision`.',
    model: 'RelevanceDecision',
    file: 'app/services/relevance_service',
  },
  {
    id: 'strategy',
    title: 'Strategy',
    icon: 'compass',
    short: 'Plan the content angle',
    detail: 'A `ContentStrategy` is generated per item via the intelligence endpoint before drafting begins.',
    model: 'ContentStrategy',
    file: 'app/api/v1/endpoints/intelligence.py',
  },
  {
    id: 'generate',
    title: 'Generate',
    icon: 'sparkles',
    short: 'Draft on-brand content',
    detail: '`ContentGenerationService` calls the AI Factory with brand tone and platform limits, then adapts drafts into per-platform variants.',
    model: 'GeneratedContent · ContentPlatformVariant',
    file: 'app/services/content_generation_service',
  },
  {
    id: 'qc',
    title: 'QC',
    icon: 'shield',
    short: 'Rubric-based checks',
    detail: 'QC prompts score drafts against predefined rubrics. Failed QC automatically moves content to `NEEDS_REVIEW`.',
    model: 'QualityCheck',
    file: 'app/services/qc_service',
  },
  {
    id: 'publish',
    title: 'Publish',
    icon: 'send',
    short: 'Schedule & ship to social',
    detail: 'The publishing worker picks up due `PublishJob` rows and dispatches them to platform adapters, recording a `PublishResult`.',
    model: 'PublishJob · PublishResult',
    file: 'app/workers/publishing.py',
  },
];

export const FEATURES = [
  {
    id: 'generation',
    area: 'gen',
    icon: 'sparkles',
    title: 'AI Content Generation',
    eyebrow: 'Multi-provider',
    description:
      'A factory-pattern AI layer switches between OpenAI, Anthropic and Gemini at runtime. Providers and models are configured in the database, and every call is tracked in AIUsageRecord.',
    visual: 'providers',
  },
  {
    id: 'classification',
    area: 'cls',
    icon: 'tag',
    title: 'Smart Classification & Relevance',
    eyebrow: 'Signal over noise',
    description:
      'Every SourceItem is mapped to predefined categories and scored for relevance, so only content worth publishing moves forward.',
    visual: 'categories',
  },
  {
    id: 'platforms',
    area: 'plt',
    icon: 'layers',
    title: 'Platform Adaptation',
    eyebrow: 'Meta · LinkedIn · X',
    description:
      'Drafts become platform-specific ContentPlatformVariants that respect each network’s format and hard character limits.',
    visual: 'platforms',
  },
  {
    id: 'qc',
    area: 'qc',
    icon: 'shield',
    title: 'Quality Checks with Rubrics',
    eyebrow: 'Pass / Fail scoring',
    description:
      'QC prompts evaluate drafts against predefined rubrics. Scores are stored as QualityCheck records.',
    visual: 'rubric',
  },
  {
    id: 'review',
    area: 'rev',
    icon: 'users',
    title: 'Human-in-the-loop Review',
    eyebrow: 'Review queues',
    description:
      'Anything QC flags, or anything routed by configuration, lands in NEEDS_REVIEW. A person approves it before it is scheduled. AI parse failures fall back to safe defaults that force human review.',
    visual: 'review',
  },
  {
    id: 'security',
    area: 'sec',
    icon: 'lock',
    title: 'Multi-tenant & Secure',
    eyebrow: 'Org-scoped by default',
    description:
      'JWT auth, bcrypt passwords and OrganizationMembership tenancy, with every query filtered by org_id. Third-party secrets are Fernet-encrypted (AES-128-CBC).',
    visual: 'security',
  },
];

export const TECH_STACK = [
  {
    id: 'fastapi',
    name: 'FastAPI',
    tagline: 'Async Python 3.12 API',
    icon: 'zap',
    color: '#22d3ee',
    description:
      'The API layer is FastAPI on Python 3.12 and fully async. Route handlers live in `app.api` and delegate business logic to `app.services`.',
    bullets: [
      'Route handlers: `auth.py`, `brands.py`, `intelligence.py`, `publishing.py`',
      'Services: classification, relevance, content generation, QC',
      'JWT Bearer authentication, tenant isolation by `org_id`',
      'Rate limiting on `/auth` via slowapi',
    ],
    modules: ['app.api', 'app.services', 'app.adapters'],
    snippet: {
      lang: 'http',
      title: 'Classify a source item',
      code: 'POST /organizations/{org_id}/items/{item_id}/classify\nAuthorization: Bearer <access_token>\n\n# -> 200 ClassificationResultRead',
    },
  },
  {
    id: 'postgres',
    name: 'PostgreSQL + pgvector',
    tagline: 'Relational + vector storage',
    icon: 'database',
    color: '#6366f1',
    description:
      'PostgreSQL 16 with the pgvector extension stores everything from tenants to publish results. Access goes through SQLAlchemy 2.0 (async), and Alembic manages migrations.',
    bullets: [
      'SQLAlchemy 2.0 async ORM + Alembic migrations',
      'Models share `UUIDPrimaryKeyMixin`, `TimestampMixin`, `SoftDeleteMixin`',
      'Core chain: SourceItem → GeneratedContent → QualityCheck → PublishJob',
      'AsyncPG connection via `DATABASE_URL`',
    ],
    modules: ['app.models'],
    snippet: {
      lang: 'python',
      title: 'app/models/brand.py',
      code: '# Brand is linked to Organization\nclass Brand(UUIDPrimaryKeyMixin, TimestampMixin, SoftDeleteMixin, Base):\n    ...',
    },
  },
  {
    id: 'celery',
    name: 'Celery + Redis',
    tagline: 'Background processing',
    icon: 'workflow',
    color: '#d946ef',
    description:
      'Celery 5.4 with a Redis 7 broker runs monitoring, AI generation, video and publishing work off the request path. Celery beat drives source monitoring on a schedule.',
    bullets: [
      '`monitoring.py`: fetch RSS/HTML feeds',
      '`content.py`: generation tasks that offload AI latency',
      '`video.py`: scene generation and rendering jobs',
      '`publishing.py`: dispatch due PublishJob rows to adapters',
    ],
    modules: ['app.workers'],
    snippet: {
      lang: 'env',
      title: 'Broker configuration',
      code: '# Celery broker\nREDIS_URL=redis://localhost:6379/0',
    },
  },
  {
    id: 'react',
    name: 'React',
    tagline: 'React 18 + TypeScript + Vite',
    icon: 'code',
    color: '#38bdf8',
    description:
      'The product frontend is React 18 with TypeScript, built with Vite and styled with Tailwind CSS. Its routes cover Brand Management, Review Queues and Analytics Dashboards.',
    bullets: [
      'Brand Management, Review Queues, Analytics Dashboards',
      'Auth state via Context/Zustand',
      'HTTP interceptors attach the JWT to every request',
      'Tailwind CSS styling',
    ],
    modules: ['frontend/'],
    snippet: {
      lang: 'http',
      title: 'Every API call carries the JWT',
      code: 'GET /brands\nAuthorization: Bearer <access_token>\n\n# -> 200 BrandRead[]',
    },
  },
  {
    id: 'ai-factory',
    name: 'AI Factory',
    tagline: 'OpenAI · Anthropic · Gemini',
    icon: 'cpu',
    color: '#a855f7',
    description:
      '`app/ai/factory.py` manages active model switching. Providers are configured in `AIProviderConfig` with Fernet-encrypted keys, and usage is recorded in `AIUsageRecord`.',
    bullets: [
      'Provider + model resolved from the DB at runtime',
      'API keys encrypted with Fernet (AES-128-CBC)',
      'Usage tracked per call in `AIUsageRecord`',
      'JSON parse failures degrade gracefully to Human Review',
    ],
    modules: ['app.ai'],
    snippet: {
      lang: 'text',
      title: 'Request path',
      code: 'ContentGenerationService\n  -> AI Factory (app/ai/factory.py)\n  -> AIProviderConfig (OpenAI | Anthropic | Gemini)\n  -> GeneratedContent  (+ AIUsageRecord)',
    },
  },
];

export const DATA_FLOW = [
  'Source Monitoring',
  'Extraction (SourceItem)',
  'Classification (ClassificationResult)',
  'Relevance (RelevanceDecision)',
  'Strategy (ContentStrategy)',
  'Generation (GeneratedContent)',
  'Variants (ContentPlatformVariant)',
  'QC (QualityCheck)',
  'Human Review',
  'Publish Job (PublishJob)',
  'Adapter API',
  'Result (PublishResult)',
];

export const PLATFORMS = [
  {
    id: 'meta',
    name: 'Meta',
    subtitle: 'Facebook Pages & Instagram Business',
    color: '#0866ff',
    adapter: 'MetaAdapter',
    auth: 'OAuth code exchange → long-lived token',
    points: [
      'OAuth code exchange via `POST /platform-connections/meta/exchange`',
      'Long-lived tokens stored encrypted in BrandPlatformConfig',
      'Supports Facebook Pages and Instagram Business accounts',
    ],
    note: { variant: 'info', text: 'Instagram requires media attached to every post.' },
  },
  {
    id: 'linkedin',
    name: 'LinkedIn',
    subtitle: 'Posts API',
    color: '#0a66c2',
    adapter: 'LinkedInAdapter',
    auth: 'OAuth Authorization Code',
    points: [
      'Publishes through the Posts API (`/rest/posts`)',
      'OAuth Authorization Code flow',
      'Credentials from BrandPlatformConfig at publish time',
    ],
    note: { variant: 'warning', text: 'Video publishing to LinkedIn is currently stubbed/deferred.' },
  },
  {
    id: 'x',
    name: 'X (Twitter)',
    subtitle: 'API v2',
    color: '#e7e9ea',
    adapter: 'X adapter',
    auth: 'OAuth 2.0 + PKCE',
    points: [
      'API v2 with PKCE authorization',
      'Refresh tokens rotated actively',
      'Hard character limits enforced in generation prompts',
    ],
    note: { variant: 'warning', text: 'Media upload to X requires legacy OAuth 1.0a (deferred).' },
  },
];

/* --------------------------------------------------------------------------
 * Content status flow
 * ------------------------------------------------------------------------ */

export const CONTENT_STATES = [
  { id: 'DRAFT', meaning: 'AI-generated content has been created and adapted for a platform.' },
  { id: 'NEEDS_REVIEW', meaning: 'QC flagged the draft, or configuration requires manual review.' },
  { id: 'APPROVED', meaning: 'A reviewer approved the content for publishing.' },
  { id: 'SCHEDULED', meaning: 'A PublishJob exists and is waiting for its due time.' },
  { id: 'PUBLISHED', meaning: 'The adapter call succeeded and a PublishResult was recorded.' },
  { id: 'FAILED', meaning: 'The adapter call failed; the error is recorded in PublishResult.' },
];

/* --------------------------------------------------------------------------
 * Documentation
 * Groups are shown as tabs; sections inside a group appear in the sidebar.
 * ------------------------------------------------------------------------ */

export const DOC_GROUPS = [
  {
    id: 'foundations',
    label: 'Foundations',
    icon: 'layers',
    sections: [
      {
        id: 'architecture',
        title: 'Architecture',
        icon: 'layers',
        summary: 'Backend, frontend, modules and the end-to-end data flow.',
        keywords: ['fastapi', 'stack', 'modules', 'react', 'celery', 'postgres', 'data flow'],
        blocks: [
          {
            type: 'p',
            text: 'CIE is an AI-powered content pipeline. An async **FastAPI** backend exposes the API, **Celery** workers do the heavy lifting, **PostgreSQL with pgvector** stores state, and a **React** single-page app gives teams their review queues and dashboards.',
          },
          { type: 'h3', text: 'Backend Architecture' },
          {
            type: 'table',
            columns: ['Component', 'Technology'],
            rows: [
              ['Framework', 'FastAPI (Python 3.12, Async)'],
              ['Database', 'PostgreSQL 16 with `pgvector`'],
              ['ORM', 'SQLAlchemy 2.0 (Async) + Alembic for migrations'],
              ['Background Jobs', 'Celery 5.4 + Redis 7'],
              ['AI Abstraction', 'Factory pattern for OpenAI, Anthropic, Gemini (`app/ai/factory.py`)'],
            ],
          },
          { type: 'h3', text: 'Frontend Architecture' },
          {
            type: 'table',
            columns: ['Component', 'Technology'],
            rows: [
              ['Framework', 'React 18 + TypeScript + Vite'],
              ['Styling', 'Tailwind CSS'],
            ],
          },
          {
            type: 'callout',
            variant: 'info',
            title: 'About this website',
            text: 'These docs describe the CIE product. This website is a separate showcase, built with React 18, plain CSS, Express and PostgreSQL.',
          },
          { type: 'h3', text: 'Major Modules & Dependencies' },
          {
            type: 'table',
            columns: ['Module', 'Purpose'],
            codeColumns: [0],
            rows: [
              ['app.api', 'FastAPI route handlers (e.g. `auth.py`, `brands.py`, `intelligence.py`, `publishing.py`)'],
              ['app.services', 'Core business logic (`classification_service`, `relevance_service`, `content_generation_service`, `qc_service`)'],
              ['app.workers', 'Celery background tasks (`monitoring.py`, `content.py`, `video.py`, `publishing.py`)'],
              ['app.models', 'SQLAlchemy ORM definitions (`brand.py`, `content.py`, `source.py`, `publishing.py`, `video.py`)'],
              ['app.adapters', 'Social media and scraping integration (Meta, LinkedIn, X, HTML)'],
            ],
          },
          { type: 'h3', text: 'Data Flow' },
          { type: 'flow', steps: DATA_FLOW },
        ],
      },
      {
        id: 'workflows',
        title: 'End-to-End Workflows',
        icon: 'workflow',
        summary: 'Source monitoring, content generation and publishing, step by step.',
        keywords: ['monitoring', 'generation', 'publishing', 'worker', 'pipeline'],
        blocks: [
          {
            type: 'p',
            text: 'Three workflows carry content from the open web to a published post. Each one starts in a worker or endpoint and hands its output to the next stage.',
          },
          {
            type: 'workflow',
            items: [
              {
                title: 'Source Monitoring',
                icon: 'radar',
                fields: [
                  ['Starting point', '`app/workers/monitoring.py` (Celery beat)'],
                  ['Processing', 'Checks HTML/RSS feeds, creates `SourceItem` in DB'],
                  ['Output', '`SourceItem` records'],
                  ['Next step', 'Classification'],
                ],
              },
              {
                title: 'Content Generation',
                icon: 'sparkles',
                fields: [
                  ['Starting point', '`app/api/v1/endpoints/promptify.py` or background worker `app/workers/content.py`'],
                  ['Function / class', '`ContentGenerationService` calling AI Factory'],
                  ['Input', 'Context from `SourceItem`, constraints from `Brand`'],
                  ['Processing', 'AI model drafts content based on templates'],
                  ['Output', '`GeneratedContent` model'],
                  ['Next step', 'Platform Adaptation & QC'],
                ],
              },
              {
                title: 'Publishing',
                icon: 'send',
                fields: [
                  ['Starting point', '`app/workers/publishing.py`'],
                  ['Processing', 'Pulls `PublishJob`, uses `app.adapters` (e.g. `MetaAdapter`, `LinkedInAdapter`) with OAuth credentials from `BrandPlatformConfig`'],
                  ['Output', '`PublishResult` (Success/Error)'],
                ],
              },
            ],
          },
        ],
      },
      {
        id: 'status-flow',
        title: 'Content Status Flow',
        icon: 'activity',
        summary: 'DRAFT → NEEDS_REVIEW → APPROVED → SCHEDULED → PUBLISHED / FAILED.',
        keywords: ['state', 'status', 'draft', 'review', 'approved', 'scheduled', 'published', 'failed'],
        blocks: [
          {
            type: 'p',
            text: 'Every piece of generated content moves through a small state machine. `NEEDS_REVIEW` is entered when QC flags a draft or when configuration requires manual review.',
          },
          { type: 'state' },
          {
            type: 'table',
            columns: ['State', 'Meaning'],
            codeColumns: [0],
            rows: CONTENT_STATES.map((s) => [s.id, s.meaning]),
          },
        ],
      },
    ],
  },
  {
    id: 'data-api',
    label: 'Data & API',
    icon: 'database',
    sections: [
      {
        id: 'database',
        title: 'Database Models',
        icon: 'database',
        summary: 'SQLAlchemy models from tenants to publish results.',
        keywords: ['model', 'sqlalchemy', 'user', 'organization', 'brand', 'sourceitem', 'publishjob', 'video'],
        blocks: [
          {
            type: 'p',
            text: 'Models are SQLAlchemy 2.0 declarative classes. Tenant-level entities share the UUID primary key, timestamp and soft-delete mixins.',
          },
          {
            type: 'table',
            columns: ['Model', 'File', 'Description'],
            codeColumns: [0, 1],
            rows: [
              ['User', 'app/models/user.py', 'Tenant base'],
              ['Organization', 'app/models/org.py', '`Organization(UUIDPrimaryKeyMixin, TimestampMixin, SoftDeleteMixin, Base)`'],
              ['Brand', 'app/models/brand.py', '`Brand(UUIDPrimaryKeyMixin, TimestampMixin, SoftDeleteMixin, Base)`, linked to Organization'],
              ['SourceItem', 'app/models/source.py', 'Stores extracted content'],
              ['GeneratedContent', 'app/models/content.py', 'Drafts created by AI'],
              ['ContentPlatformVariant', 'app/models/content.py', 'Platform-specific text'],
              ['QualityCheck', 'app/models/content.py', 'Stores AI rubric evaluation scores'],
              ['VideoBrief / VideoScene', 'app/models/video.py', 'For video generation pipelines'],
              ['PublishJob / PublishResult', 'app/models/publishing.py', 'Scheduling and logging'],
            ],
          },
          {
            type: 'code',
            lang: 'python',
            title: 'Shared mixins (as declared)',
            code: '# app/models/org.py\nclass Organization(UUIDPrimaryKeyMixin, TimestampMixin, SoftDeleteMixin, Base):\n    ...\n\n# app/models/brand.py  (linked to Organization)\nclass Brand(UUIDPrimaryKeyMixin, TimestampMixin, SoftDeleteMixin, Base):\n    ...',
          },
          {
            type: 'callout',
            variant: 'info',
            title: 'Demo schema',
            text: 'The Pipeline Simulator on this site uses a simplified PostgreSQL schema: `source_items`, `generated_contents` and `pipeline_events`.',
          },
        ],
      },
      {
        id: 'api-reference',
        title: 'API Reference',
        icon: 'code',
        summary: 'Key endpoints under app/api/v1/endpoints/.',
        keywords: ['endpoint', 'rest', 'login', 'brands', 'classify', 'strategy', 'health', 'meta exchange', 'jwt'],
        blocks: [
          {
            type: 'p',
            text: 'Key endpoints live in `app/api/v1/endpoints/`. Requests authenticate with a JWT sent in the Bearer header. Tenants are isolated through URL parameters or token context.',
          },
          {
            type: 'endpoints',
            items: [
              { method: 'POST', path: '/auth/login', file: 'auth.py', notes: 'Returns `TokenResponse`' },
              { method: 'GET', path: '/brands', file: 'brands.py', notes: 'Returns list of `BrandRead`' },
              {
                method: 'POST',
                path: '/organizations/{org_id}/items/{item_id}/classify',
                file: 'intelligence.py',
                notes: 'Calls `ClassificationService`. Returns `ClassificationResultRead`',
              },
              {
                method: 'POST',
                path: '/organizations/{org_id}/items/{item_id}/strategy',
                file: 'intelligence.py',
                notes: 'Generates `ContentStrategy`',
              },
              {
                method: 'POST',
                path: '/platform-connections/meta/exchange',
                file: 'platform_connections.py',
                notes: 'OAuth code exchange for Meta',
              },
              { method: 'GET', path: '/health/detail', file: 'health.py', notes: 'Returns granular system status' },
            ],
          },
          {
            type: 'code',
            lang: 'http',
            title: 'Authenticated request',
            code: 'POST /organizations/{org_id}/items/{item_id}/strategy\nAuthorization: Bearer <access_token>\n\n# -> ContentStrategy',
          },
          { type: 'h3', text: 'Demo API (this website)' },
          {
            type: 'p',
            text: 'The Pipeline Simulator calls a small Express API on port 4000. It uses simulated AI and makes no provider calls.',
          },
          {
            type: 'endpoints',
            items: [
              { method: 'GET', path: '/api/source-items', file: 'server/routes/sourceItems.js', notes: 'Source items with their generated drafts' },
              { method: 'POST', path: '/api/source-items/:id/classify', file: 'server/routes/sourceItems.js', notes: 'NEW → CLASSIFIED (simulated category + relevance)' },
              { method: 'POST', path: '/api/source-items/:id/generate', file: 'server/routes/sourceItems.js', notes: 'Body `{ "platform": "linkedin" }`; creates a draft and runs QC' },
              { method: 'POST', path: '/api/generated-contents/:id/approve', file: 'server/routes/generatedContents.js', notes: 'DRAFT / NEEDS_REVIEW → APPROVED' },
              { method: 'GET', path: '/api/pipeline-events', file: 'server/routes/events.js', notes: 'Live event feed (`?limit`, `?since_id`)' },
              { method: 'GET', path: '/api/health', file: 'server/index.js', notes: 'API + database status' },
            ],
          },
          {
            type: 'code',
            lang: 'bash',
            title: 'Try it with curl',
            code: '# Generate an X draft for source item 5\ncurl -X POST http://localhost:4000/api/source-items/5/generate \\\n  -H "Content-Type: application/json" \\\n  -d \'{"platform": "x"}\'',
          },
        ],
      },
      {
        id: 'auth',
        title: 'Authentication & Multi-Tenancy',
        icon: 'lock',
        summary: 'JWT, OrganizationMembership and org_id-scoped queries.',
        keywords: ['jwt', 'bcrypt', 'tenant', 'organization', 'membership', 'login', 'security', 'slowapi'],
        blocks: [
          {
            type: 'list',
            items: [
              'User logs in and receives a JWT containing `user_id`.',
              'Each user belongs to organizations through `OrganizationMembership`.',
              'Data is filtered strictly by `org_id` in SQLAlchemy queries.',
              'Passwords are hashed with `bcrypt` directly.',
              'Login is rate-limited via `slowapi` on `/auth`.',
            ],
          },
          { type: 'flow', steps: ['POST /auth/login', 'JWT (user_id)', 'OrganizationMembership', 'org_id-scoped queries'] },
          {
            type: 'code',
            lang: 'http',
            title: 'Frontend interceptor result',
            code: 'GET /brands\nAuthorization: Bearer <access_token>',
          },
        ],
      },
    ],
  },
  {
    id: 'intelligence',
    label: 'Intelligence',
    icon: 'cpu',
    sections: [
      {
        id: 'ai-system',
        title: 'AI System',
        icon: 'cpu',
        summary: 'Factory, providers, usage tracking, prompts and fallback behavior.',
        keywords: ['openai', 'anthropic', 'gemini', 'factory', 'provider', 'fernet', 'prompt', 'fallback', 'usage'],
        blocks: [
          {
            type: 'cards',
            items: [
              { icon: 'cpu', title: 'Factory', text: '`app/ai/factory.py` manages active model switching.' },
              { icon: 'key', title: 'Providers', text: 'Configured in `AIProviderConfig` (DB). Keys are encrypted with Fernet (AES-128-CBC).' },
              { icon: 'activity', title: 'Models used', text: 'Read from the DB at runtime. Usage is tracked in `AIUsageRecord`.' },
              { icon: 'shield', title: 'Fallback', text: 'Degrades gracefully on JSON parsing failures by flagging content for Human Review.' },
            ],
          },
          { type: 'flow', steps: ['Service call', 'AI Factory', 'OpenAI | Anthropic | Gemini', 'Parse JSON', 'Result or Human Review'] },
          { type: 'h3', text: 'AI Prompts' },
          {
            type: 'list',
            items: [
              '**Classification** prompts map content to predefined categories.',
              '**Generation** prompts inject `Brand` tone, constraints and platform limits.',
              '**QC** prompts use predefined rubrics to output Pass/Fail scoring.',
            ],
          },
          {
            type: 'callout',
            variant: 'info',
            title: 'Where prompts live',
            text: 'Prompts are implemented in code, generally in the `services/` or `ai/` directories.',
          },
          { type: 'h3', text: 'Error handling' },
          {
            type: 'list',
            items: [
              '**AI parse errors:** fall back to safe defaults (e.g. a failed QC score) to force human intervention.',
              '**API rate limits:** handled via `slowapi` on `/auth`.',
              '**Tests:** in-memory SQLite with `pytest`; mock AI clients simulate generation payloads.',
            ],
          },
        ],
      },
      {
        id: 'brand-context',
        title: 'Brand Context',
        icon: 'compass',
        summary: 'Name, tone, audience and platform configs.',
        keywords: ['brand', 'tone', 'audience', 'voice', 'brandplatformconfig', 'credentials'],
        blocks: [
          {
            type: 'p',
            text: 'The `Brand` model carries the context that generation prompts inject: who is speaking, how they sound and who they speak to.',
          },
          {
            type: 'cards',
            items: [
              { icon: 'tag', title: 'Name', text: 'The brand identity content is written for.' },
              { icon: 'sparkles', title: 'Tone', text: 'For example Professional or Casual. Injected into generation prompts.' },
              { icon: 'users', title: 'Audience', text: 'Who the content is for, which shapes the angle and vocabulary.' },
              { icon: 'key', title: 'Platform Configs', text: 'Linked `BrandPlatformConfig` rows containing encrypted credentials.' },
            ],
          },
          {
            type: 'code',
            lang: 'python',
            title: 'app/models/brand.py',
            code: '# Linked to Organization; platform credentials live in BrandPlatformConfig\nclass Brand(UUIDPrimaryKeyMixin, TimestampMixin, SoftDeleteMixin, Base):\n    ...',
          },
        ],
      },
      {
        id: 'background-jobs',
        title: 'Background Jobs',
        icon: 'workflow',
        summary: 'Celery tasks in app/workers/.',
        keywords: ['celery', 'redis', 'beat', 'task', 'worker', 'monitoring', 'video', 'queue'],
        blocks: [
          {
            type: 'p',
            text: 'Celery 5.4 with a Redis 7 broker (`REDIS_URL`) runs every slow or scheduled task. Celery beat triggers source monitoring.',
          },
          {
            type: 'table',
            columns: ['Task File', 'Purpose'],
            codeColumns: [0],
            rows: [
              ['monitoring.py', '`@celery_app.task` for fetching RSS/HTML feeds'],
              ['content.py', 'Generation tasks to offload AI latency'],
              ['video.py', 'Scene generation and rendering jobs'],
              ['publishing.py', 'Scheduler checks for due `PublishJob` rows and dispatches to Adapters'],
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'publishing',
    label: 'Publishing',
    icon: 'send',
    sections: [
      {
        id: 'publishing',
        title: 'Social Media Publishing',
        icon: 'send',
        summary: 'Adapters for Meta, LinkedIn and X.',
        keywords: ['adapter', 'meta', 'facebook', 'instagram', 'linkedin', 'x', 'twitter', 'oauth', 'pkce'],
        blocks: [
          {
            type: 'table',
            columns: ['Platform', 'Integration Details'],
            rows: [
              ['Meta', 'OAuth Code Exchange → Long-lived token. Facebook Pages & Instagram Business support'],
              ['LinkedIn', 'Posts API (`/rest/posts`). OAuth Authorization Code'],
              ['X (Twitter)', 'API v2 + PKCE. Refresh tokens rotated actively'],
            ],
          },
          { type: 'h3', text: 'Code relationships' },
          { type: 'flow', steps: ['PublishJob', 'PublishingWorker', 'AdapterFactory', 'MetaAdapter / LinkedInAdapter', 'PublishResult'] },
        ],
      },
      {
        id: 'business-rules',
        title: 'Business Rules',
        icon: 'checkCircle',
        summary: 'Rules enforced across generation, QC and publishing.',
        keywords: ['rules', 'instagram media', 'character limit', 'qc', 'needs_review'],
        blocks: [
          {
            type: 'cards',
            items: [
              { icon: 'video', title: 'Instagram needs media', text: 'Instagram requires media attached to posts.' },
              { icon: 'shield', title: 'Failed QC → review', text: 'Failed QC automatically moves content to `NEEDS_REVIEW`.' },
              { icon: 'file', title: 'X character limits', text: 'Hard character limits are enforced in generation prompts for X (Twitter).' },
            ],
          },
        ],
      },
      {
        id: 'limitations',
        title: 'Current Limitations',
        icon: 'alert',
        summary: 'Known gaps that are stubbed or deferred.',
        keywords: ['limitations', 'deferred', 'stub', 'video linkedin', 'oauth 1.0a', 'media upload'],
        blocks: [
          {
            type: 'callout',
            variant: 'warning',
            title: 'LinkedIn video',
            text: 'Video publishing to LinkedIn is currently stubbed/deferred.',
          },
          {
            type: 'callout',
            variant: 'warning',
            title: 'X media upload',
            text: 'Media upload to X requires legacy OAuth 1.0a (deferred).',
          },
        ],
      },
    ],
  },
  {
    id: 'operations',
    label: 'Operations',
    icon: 'settings',
    sections: [
      {
        id: 'configuration',
        title: 'Configuration',
        icon: 'settings',
        summary: 'Required environment variables.',
        keywords: ['env', 'environment', 'secret_key', 'encryption_key', 'database_url', 'redis_url', 'meta_app_id', 'linkedin_client_id'],
        blocks: [
          {
            type: 'table',
            columns: ['Variable', 'Purpose'],
            codeColumns: [0],
            rows: [
              ['SECRET_KEY', 'JWT signing (Required)'],
              ['ENCRYPTION_KEY', 'Fernet key for 3rd party secrets (Required)'],
              ['DATABASE_URL', 'Postgres AsyncPG connection string'],
              ['REDIS_URL', 'Celery broker'],
              ['META_APP_ID, LINKEDIN_CLIENT_ID, …', 'Platform OAuth credentials'],
            ],
          },
          {
            type: 'code',
            lang: 'env',
            title: '.env (placeholders)',
            code: '# Required\nSECRET_KEY=<jwt-signing-secret>\nENCRYPTION_KEY=<fernet-key>\n\n# Infrastructure\nDATABASE_URL=postgresql+asyncpg://<user>:<password>@localhost:5432/<db>\nREDIS_URL=redis://localhost:6379/0\n\n# Platform OAuth credentials\nMETA_APP_ID=<meta-app-id>\nLINKEDIN_CLIENT_ID=<linkedin-client-id>',
          },
          {
            type: 'callout',
            variant: 'warning',
            title: 'Never commit secrets',
            text: '`SECRET_KEY` and `ENCRYPTION_KEY` are required. Keep real values out of version control.',
          },
        ],
      },
      {
        id: 'knowledge-map',
        title: 'Master Knowledge Map',
        icon: 'map',
        summary: 'Concept → File → DB Model.',
        keywords: ['map', 'concept', 'file', 'model', 'overview', 'index'],
        blocks: [
          {
            type: 'table',
            columns: ['Concept', 'File', 'DB Model'],
            codeColumns: [1, 2],
            rows: [
              ['Core Auth', 'app/api/v1/endpoints/auth.py', 'User'],
              ['AI Abstraction', 'app/ai/factory.py', 'AIProviderConfig'],
              ['Background Processing', 'app/workers/*', 'BackgroundJob'],
              ['Brand Settings', 'app/api/v1/endpoints/brands.py', 'Brand'],
            ],
          },
        ],
      },
    ],
  },
];

/** Flat list of all doc sections with their group id. */
export const DOC_SECTIONS = DOC_GROUPS.flatMap((group) =>
  group.sections.map((section) => ({ ...section, groupId: group.id, groupLabel: group.label }))
);

/** Index for the Ctrl/Cmd+K command palette. */
export const SEARCH_INDEX = [
  { id: 'page-home', title: 'Home', group: 'Pages', icon: 'home', to: '/', keywords: ['landing', 'start'] },
  { id: 'page-docs', title: 'Documentation', group: 'Pages', icon: 'book', to: '/docs', keywords: ['docs', 'reference'] },
  { id: 'page-demo', title: 'Pipeline Simulator demo', group: 'Pages', icon: 'play', to: '/demo', keywords: ['demo', 'try', 'simulator', 'live'] },
  ...LANDING_NAV.map((n) => ({
    id: `landing-${n.id}`,
    title: n.label,
    group: 'Landing',
    icon: 'arrowRight',
    to: `/#${n.id}`,
    keywords: [n.id],
  })),
  ...DOC_SECTIONS.map((s) => ({
    id: `doc-${s.id}`,
    title: s.title,
    group: `Docs · ${s.groupLabel}`,
    icon: s.icon,
    to: `/docs#${s.id}`,
    summary: s.summary,
    keywords: s.keywords || [],
  })),
];
