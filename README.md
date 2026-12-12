# DocShare — lightweight collaborative document editor

Rich-text editor with file import, owner/shared documents, and SQLite persistence.

## Run locally
```bash
npm install
npm start          # http://localhost:3000
npm test           # automated API tests (node:test)
```
Requires Node 18+. Env vars: `PORT`, `DB_PATH` (default `./data.db`).

## Demo users (mocked auth)
`alice@example.com`, `bob@example.com`, `carol@example.com` — pick one on the login screen. Use "switch user" to test sharing.

**Suggested review flow:** log in as Alice → New → format text → Share with bob@example.com (view or edit) → switch to Bob → see it under "Shared with me" with its role badge.

## Features
- Create, rename (title field), edit, autosave, reopen documents
- Bold / italic / underline, H1–H3, bulleted + numbered lists
- Import `.txt`, `.md`, `.docx` → new editable document (5 MB max; limits shown in UI)
- Sharing by email with `view` or `edit` role; owned vs shared lists with badges; owner can revoke/delete
- Server-side HTML sanitization, validation, permission checks on every route

## Deploy (Render, free tier)
New Web Service → connect repo → Build: `npm install` → Start: `npm start`. Note: the free tier has an ephemeral disk, so SQLite data resets on redeploy; attach a disk and set `DB_PATH` to keep data.

## Known limitations
No real-time collaboration (last write wins), mocked auth, in-memory sessions, `.md` import supports a subset (headings, lists, bold/italic), no version history.
