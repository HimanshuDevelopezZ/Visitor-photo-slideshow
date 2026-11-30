# Visitor Photo Slideshow

A full-stack web application where visitors check in with their name, give explicit public-display consent, and upload photos that immediately play on a Smart TV or computer display—including previous photos for returning visitors.

## Features
- **Neumorphic Visitor Check-In UI (`/`):** Tactile soft-UI form with smooth motion, drag-and-drop photo previews, client-side validation, and automatic returning-visitor recognition.
- **Dark-Neumorphic Smart TV Display (`/display.html`):** Full-screen slideshow with dual-layer crossfade, subtle Ken Burns motion, slide progress bar, and real-time Server-Sent Events (SSE) updates.
- **Returning Visitor Replay:** Recognizes returning visitors by `name` + optional `passcode`/`email` and queues both their newly uploaded photos and their previous photos.
- **Privacy & Consent:** Requires explicit public-display consent before uploading and provides one-click consent revocation (`POST /api/visitors/:id/revoke`) that immediately removes photos from active displays.
- **Security & Concurrency:** Validates file MIME types, size/count limits, and binary **magic-byte signatures** in memory before writing to disk; serializes metadata writes and queues concurrent uploads FIFO.

## Tech Stack
- **Backend:** Node.js (`v22`), Express, Multer, Server-Sent Events (SSE)
- **Storage:** Local filesystem (`uploads/`) + serialized atomic JSON store (`data/db.json`)
- **Frontend:** HTML5, CSS3 (Neumorphism UI, `Outfit` & `Plus Jakarta Sans` fonts), Vanilla ES6 JavaScript
- **Testing:** Node.js built-in test runner (`node --test`)

## Setup & Run Instructions
1. **Install dependencies:**
   ```bash
   npm install
   ```
2. **Configure environment:**
   Copy `.env.example` to `.env` (optional—safe defaults are built in):
   ```bash
   cp .env.example .env
   ```
3. **Start the server:**
   ```bash
   npm start
   ```
4. **Open in browser:**
   - **Visitor Check-In / Upload:** `http://localhost:3000/`
   - **Smart TV / Computer Display:** `http://localhost:3000/display.html`

## Running Automated Tests
```bash
npm test
```
Tests run against an isolated temporary directory (`os.tmpdir()`) and verify validation, magic-byte spoofing rejection, returning-visitor replay, concurrent uploads, and consent revocation.

## Project Documentation
- [ARCHITECTURE.md](./ARCHITECTURE.md) — Tech stack rationale, data model, and system diagram
- [ASSUMPTIONS.md](./ASSUMPTIONS.md) — Design decisions and documented requirement gaps
- [AI_LOG.md](./AI_LOG.md) — Key AI interactions, mistakes caught, and fixes applied
