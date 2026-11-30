# Design Assumptions & Gap Decisions

The assignment leaves several operational details open-ended. Below is every gap filled and the reasoning behind each choice.

## 1. Returning Visitor Identification
- **Gap:** The prompt asks to recognize returning visitors using their name, without specifying how to handle two different people who share the same name (e.g., two visitors named "Alex").
- **Decision:** Visitors are matched by a normalized composite key `lowercase(trim(name))::lowercase(trim(passcode))`, where `passcode` is an optional short code or email.
- **Why:**
  - If a visitor enters only their name, they are still recognized on future visits (low friction).
  - If they add a 4-digit code or email, it prevents name collisions with other visitors.
  - No passwords or heavy authentication are required for a quick kiosk/event check-in.

## 2. Privacy & Public Display Consent
- **Gap:** Photos of people are displayed on a public Smart TV, raising privacy concerns.
- **Decision:**
  - **Explicit Opt-In:** The upload API (`POST /api/upload`) rejects any request where `consent` is not `true`, enforced both in the UI and on the server.
  - **Consent Revocation:** Returning visitors see a **"Remove my previous photos"** button (`POST /api/visitors/:id/revoke`) that marks their photos inactive and broadcasts `photos_revoked` over SSE so the Smart TV immediately removes them.
  - **Minimal PII:** Only the visitor's display name and upload timestamp appear on the TV; optional passcodes/emails are never displayed publicly.

## 3. File Validation & Upload Limits
- **Gap:** Specific file types, file sizes, and batch limits are not specified.
- **Decision:**
  - Allowed formats: `JPEG`, `PNG`, `WebP`, and `GIF`.
  - Default limits (configurable via `.env`): **5 MB per photo**, **5 photos per upload**.
  - **Magic-Byte Verification:** Files are buffered in memory (`multer.memoryStorage()`) and checked for valid binary headers (`FF D8 FF` for JPEG, `89 50 4E 47` for PNG, `GIF87a/89a`, `RIFF....WEBP`) before writing to disk.
- **Why:** Checking only file extensions or browser-supplied MIME types is easily bypassed by renaming an HTML or executable file to `.png`.

## 4. Concurrent Uploads & Slideshow Queueing
- **Gap:** What happens when several people upload at the exact same time?
- **Decision:**
  - **Backend Persistence:** `src/store.js` serializes all `db.json` writes through an in-memory promise queue (`enqueueWrite`) and writes via temp-file + atomic `rename()` so concurrent requests never corrupt JSON state.
  - **Display Playback:** `public/js/display.js` maintains a FIFO `priorityQueue` for live SSE `photos_added` events. If 3 visitors upload simultaneously, each visitor's photos play in turn for the full `SLIDE_DURATION_MS` (default `6000 ms`) without interrupting each other.
  - **Returning Visitor Replay:** When a returning visitor uploads, their new photos are queued first, immediately followed by their previously consented photos.

## 5. Display Idle Behavior & Slide Duration
- **Gap:** Duration per slide and what happens when no one is actively uploading.
- **Decision:** Each slide plays for `SLIDE_DURATION_MS` (default `6000 ms` / 6 seconds). Once the `priorityQueue` drains, the display smoothly cycles through the recent `ambientPhotos` loop (capped at `MAX_QUEUE_PHOTOS = 50`).
