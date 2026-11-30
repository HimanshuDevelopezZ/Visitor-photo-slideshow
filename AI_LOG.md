# AI Collaboration Log

This log documents key prompts, design decisions, and mistakes/issues caught and resolved while building the Visitor Photo Slideshow step by step.

## Key Interactions

1. **Step 1 — Step-by-step student workflow & repo initialization**
   - *Prompt:* Requested building the app with smooth motions, Neumorphism UI, professional fonts, and small student-like tasks so each step could be committed cleanly.
   - *Outcome:* Established a 7-step plan starting with `.gitignore`, `.env.example`, `package.json`, and initial `README.md`.

2. **Step 2 — Backend server, SSE broadcaster, and storage**
   - *Prompt:* Proceed to Step 2 to build the Express server, storage layer, and real-time stream.
   - *Outcome:* Created `src/config.js`, `src/store.js`, `src/sse.js`, and `src/server.js`, and verified `/api/health`.

3. **Step 3 — Upload validation & returning-visitor API**
   - *Prompt:* Proceed to Step 3 for upload validation, size/count limits, consent enforcement, and returning-visitor lookup.
   - *Outcome:* Implemented `src/validation.js` and `src/routes/api.js` with `POST /api/visitors/lookup`, `POST /api/upload`, `GET /api/slideshow/photos`, and `POST /api/visitors/:id/revoke`.

4. **Step 4 — Neumorphic Visitor Upload UI**
   - *Prompt:* Proceed to Step 4 to design the visitor check-in interface.
   - *Outcome:* Built `public/index.html`, `public/css/styles.css`, and `public/js/upload.js` with `Outfit` + `Plus Jakarta Sans` typography, soft clay shadows, drag-and-drop previews, and live returning-visitor lookup.

5. **Step 5 — Smart TV Slideshow Display**
   - *Prompt:* Proceed to Step 5 to build the Smart TV display.
   - *Outcome:* Built `public/display.html`, `public/css/display.css`, and `public/js/display.js` with Dark Neumorphism, dual-layer crossfade + Ken Burns motion, FIFO priority queue for concurrent uploads, and returning-visitor photo replay.

6. **Step 6 — Automated Tests & Verification**
   - *Prompt:* Proceed to Step 6 to add automated tests.
   - *Outcome:* Created `tests/api.test.js` using `node:test` and verified all 6 unit/integration tests pass.

7. **Step 7 — Documentation & Submission Readiness**
   - *Prompt:* Proceed to Step 7 to finalize `README.md`, `ASSUMPTIONS.md`, `ARCHITECTURE.md`, and `AI_LOG.md`.
   - *Outcome:* Completed all required repository documentation with architecture diagram and design rationale.

---

## Cases Where AI / Initial Approach Was Wrong & How It Was Fixed

### Case 1: Sandboxed `npm install` Network Failure
- **What went wrong:** During Step 2, running `npm install` inside the default sandboxed terminal failed with `npm error code ENOTFOUND registry.npmjs.org` because outbound network access is disabled in the sandbox.
- **How it was noticed:** The background task output exited with code `1` and printed the DNS lookup error.
- **How it was fixed:** Re-ran only `npm install` outside the sandbox (`BypassSandbox: true`) while keeping server verification and test runs inside the sandbox.

### Case 2: Relying on Browser MIME Types Instead of Binary Magic Bytes
- **What went wrong:** A standard Multer `fileFilter` only checks `file.mimetype` and filename extensions, which a user can trivially spoof by renaming a `.html` or `.txt` file to `.png`. Also, `npm install` flagged `multer@1.4.5-lts.2` as deprecated.
- **How it was noticed:** Reviewing file-validation requirements showed MIME-only checks would accept spoofed files.
- **How it was fixed:** Switched Multer to `memoryStorage()` and added `hasValidImageSignature()` in `src/validation.js` to inspect the actual binary header bytes (`PNG`, `JPEG`, `GIF`, `WebP`) before writing anything to disk—and added an automated test (`spoof.png`) to prove spoofed files are rejected with `400`.

### Case 3: Potential `db.json` Corruption Under Concurrent Uploads
- **What went wrong:** Naive `readFile` + `writeFile` JSON persistence loses updates or corrupts `db.json` if multiple visitors upload simultaneously.
- **How it was noticed:** Designing for the "what happens when several people upload at once" requirement.
- **How it was fixed:** Added `enqueueWrite()` promise-chain serialization and atomic temp-file + `rename()` writes in `src/store.js`, plus a `Promise.all` concurrent upload test in `tests/api.test.js`.
