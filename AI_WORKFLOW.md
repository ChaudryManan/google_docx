# AI Workflow Note

## Tools used
I used **Claude (Anthropic, via claude.ai chat)** as my main AI assistant for this assignment. I gave it the full assignment brief and worked with it to produce the first working version of the app. I did not use other AI coding tools for the build.

## Where AI materially sped me up
- **Scaffolding the backend:** Express routes, the SQLite schema (users, docs, shares), and file-upload handling with multer and mammoth. This would have taken me a good part of the first hour by hand.
- **Permission logic:** the single `guard('read' | 'write' | 'owner')` middleware that every document route goes through, so access rules live in one place.
- **Frontend boilerplate:** the Quill editor wiring, autosave with a debounce, the sidebar with owned and shared lists, and the share dialog.
- **Test skeleton and docs:** the initial `node:test` API tests, plus first drafts of the README and architecture note.

## What AI output I changed or rejected
- The AI initially produced a `package.json` test script (`node --test test/`) that failed on Node 22 because it needs a glob pattern. The test run caught it, and it was fixed to `node --test test/*.test.js`.
- I chose the scope cuts myself (no real-time collaboration, version history, comments or export; mocked auth instead of real login) so the core flows would be solid within the timebox.
- [EDIT THIS: add 1–3 real changes you made after reading the code, for example a UI change, a renamed route, a validation rule, an extra test, or a feature you removed. Only list things you actually did.]

## How I verified correctness, UX and reliability
- **Automated tests:** `npm test` passes. They cover the sharing and permission rules (an unshared document returns 404, a view-only user gets 403 on edit, only the owner can delete), HTML sanitization (script tags stripped, formatting kept), and Markdown-to-HTML import.
- **Manual checks:** [EDIT THIS: only keep the lines you actually did]
  - Created and formatted a document, refreshed, and confirmed content and formatting persisted.
  - Imported real `.txt`, `.md` and `.docx` files, and tried an unsupported file type to confirm the error message.
  - Shared a document as Alice with Bob as view-only, confirmed Bob's editor is read-only, then switched him to edit and confirmed he can save.
  - Confirmed Carol cannot see or open a document that was never shared with her.
- **Judgment on AI output:** I read through the generated code, especially the permission middleware and the upload path, rather than trusting it as written. I treat AI as a fast first draft, not as the source of correctness.

## Limits of this approach
AI is good at boilerplate and consistent structure, but it can miss environment details (like the Node version issue above) and cannot tell me what to prioritize for the product. Those decisions, including what to cut and what to explain in the video, were mine.