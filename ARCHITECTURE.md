# Architecture note

**Stack:** Express + better-sqlite3 (backend), static HTML + Quill 1.3 (frontend, no build step), mammoth for .docx.

**What I prioritized:** a correct permission model and a smooth editing loop over breadth. Every document route goes through one `guard('read'|'write'|'owner')` middleware, so access logic lives in one place. Non-owners without access get 404 (not 403) so document existence isn't leaked.

**Key decisions**
- **SQLite:** zero-setup, relational (docs / shares / users), easy for reviewers to run.
- **HTML as storage format:** Quill's native output; formatting survives reload. Sanitized server-side with an allow-list so shared documents can't carry XSS.
- **Mocked auth:** seeded users + bearer tokens. Real auth was out of scope; the `auth` middleware is the swap-in point.
- **Autosave (700 ms debounce)** instead of a Save button, with a visible status.
- **No build step:** fewer moving parts for reviewers and deployment.

**Deliberately cut:** real-time collaboration, version history, comments, export, real auth.

**Next with 2–4 hours:** version history (snapshot on save), Markdown/PDF export, optimistic-concurrency check (`updated_at`) to stop silent overwrites, presence indicators.
