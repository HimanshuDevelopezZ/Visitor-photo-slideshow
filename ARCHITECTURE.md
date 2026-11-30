# System Architecture

## 1. Tech Stack & Rationale
| Layer | Choice | Why |
| :--- | :--- | :--- |
| **Backend Runtime** | Node.js + Express | Lightweight, fast startup, native `FormData`/`fetch` support, and ideal for serving both REST APIs and static assets. |
| **File Upload** | Multer (`memoryStorage`) | Allows inspecting binary magic bytes in memory *before* persisting any file to `uploads/`. |
| **Real-Time Sync** | Server-Sent Events (SSE) | Unidirectional server-to-TV push over standard HTTP; auto-reconnects natively in browsers without WebSocket boilerplate. |
| **Persistence** | Atomic JSON (`data/db.json`) + Local Disk (`uploads/`) | Zero native C++ build dependencies on Windows, human-readable for grading/debugging, and safe under concurrency via serialized write queue. |
| **Frontend** | Vanilla HTML5 / CSS3 / ES6 | Zero build step, instant load, full control over Neumorphic CSS shadows and smooth dual-layer crossfade animations. |
| **Testing** | Node.js `node:test` + `node:assert` | Built into Node 22 with zero extra dev dependencies. |

## 2. Data Model (`data/db.json`)
- **Visitor**
  - `id` (UUID)
  - `key` (`normalizedName::normalizedPasscode`)
  - `name` (Display name)
  - `hasPasscode` (boolean)
  - `visitCount` (number)
  - `createdAt`, `lastVisitAt` (ISO timestamps)
- **Photo**
  - `id` (UUID)
  - `visitorId` (FK -> `Visitor.id`)
  - `visitorName` (denormalized for fast display rendering)
  - `filename`, `originalName`, `mimeType`, `sizeBytes`, `url`
  - `uploadedAt` (ISO timestamp)
  - `consentGiven` (boolean)
  - `active` (boolean — set to `false` on consent revocation)

## 3. Architecture & Real-Time Flow Diagram

```mermaid
flowchart LR
    V["Visitor Browser (/)"] -->|"1. Lookup (POST /api/visitors/lookup)"| API["Express API (/api/*)"]
    V -->|"2. Upload + Consent (POST /api/upload)"| VAL["Validation & Magic-Byte Check"]
    VAL -->|"Valid Image"| DISK["Local Disk (/uploads)"]
    VAL -->|"Metadata"| STORE["Serialized Store (data/db.json)"]
    STORE -->|"3. Broadcast photos_added"| SSE["SSE Stream (/api/slideshow/stream)"]
    SSE -->|"4. Real-Time Push"| TV["Smart TV Display (/display.html)"]
    TV -->|"5. Fetch Image"| DISK
```
