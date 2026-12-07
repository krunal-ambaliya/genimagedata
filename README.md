# Timect Catalog AI — Multimodal Product Catalog Automation Studio

An end-to-end **AI catalog automation platform** and **full-stack inventory studio** that converts raw product photography into validated, database-ready e-commerce records using **Gemini Vision AI**, **FastAPI (SSE)**, **React**, **Cloudinary**, and **Neon PostgreSQL**.

Built to replace manual product data entry with a fault-tolerant, human-in-the-loop pipeline featuring isolated batch staging, real-time streaming progress, deterministic ID allocation, and transactional rollback snapshots.

---

## Architecture & Data Flow

```text
  [React 19 + Vite Studio] ──(REST / SSE)──▶ [FastAPI Backend & Batch Manager]
                                                       │
           ┌───────────────────────────────────────────┼───────────────────────────────────────────┐
           ▼                                           ▼                                           ▼
  [AI Analysis Path]                         [Isolated Batch Staging]                    [Cloud & DB Commit Path]
  • Pillow resize (≤1024px JPEG)             • data/batches/<batch_id>/                  • Original full-res upload
  • Gemini Vision API + retry/cache          • Pause / Resume / Cancel / Retry             to Cloudinary CDN
  • Pydantic v2 schema coercion              • Human spec editor & review                • Neon PostgreSQL upsert
  • Spec normalization & slugging            • Safe MAX(id)+1 allocation                   with pre-write snapshots
```

---

## Key Engineering Highlights

- **Multimodal Extraction & Schema Enforcement:** Uses Google GenAI (`gemini-3.5-flash-lite` with automatic fallback across `GEMINI_FALLBACK_MODELS`), rate limiting, and retry handling to extract structured specifications (`WatchData` via Pydantic v2), followed by deterministic normalization (`spec_normalize.py`) and slug generation (`postprocess.py`).
- **Real-Time Batch Pipeline (SSE):** Supports both browser folder uploads and local filesystem directory scans inside isolated per-batch workspaces (`batch_manager.py`). Streams per-item lifecycle events (`pending`, `processing`, `completed`, `failed`, `cancelled`, `uploaded`, `saved`) over **Server-Sent Events** with live pause, resume, cancel, and failed-item retry controls.
- **Asset Quality Isolation:** Downscales images (`MAX_IMAGE_SIDE=1024`, JPEG) solely to optimize Gemini Vision payload size and latency, while **always uploading the original, untouched source image** (full-resolution PNG/JPG/WebP) to Cloudinary.
- **Transactional Database Safety & Rollback:** Queries live PostgreSQL `MAX(id)` for collision-free ID allocation, runs pre-commit duplicate/conflict checks, executes atomic `ON CONFLICT` upserts (`psycopg`), and saves pre-write JSON snapshots for one-command rollback (`--revert-db`, `--revert-images`, `--revert-db-images`).
- **Full-Stack Studio UI + CLI Parity:**
  - **Dashboard:** Live service health checks (Gemini API, Neon DB, Cloudinary), inventory metrics, and recent batch activity.
  - **Batch Manager:** Staging, configurable run limits/flags, real-time log stream, inline specification editor, and gated external commits (disabled by default to prevent accidental writes).
  - **Product Catalog Explorer:** Searchable, filterable, paginated view of the 25-column PostgreSQL `products` table with detail editing and CSV/JSON export.
  - **Source Library & Settings:** Local asset browser with soft-delete Trash / Recycle Bin restore, cache status tracking, and runtime Gemini API key management.
  - **Single Scanner:** Instant single-image AI analysis modal.

---

## Tech Stack

| Layer | Technologies |
|---|---|
| **Frontend** | React 19, Vite, Lucide React, Custom Dark Studio CSS |
| **Backend & Streaming** | Python 3.12, FastAPI, Uvicorn, Server-Sent Events (SSE), Pydantic v2 |
| **AI & Image Processing** | Google GenAI SDK (Gemini Vision), Pillow (`pillow`), `python-slugify` |
| **Database & Storage** | Neon PostgreSQL (`psycopg`), Cloudinary SDK |
| **CLI & Export Tools** | `gspread` / Google Sheets API, CSV/JSON import & export, Pytest |

---

## Quick Start

### 1. Setup Environment

```powershell
python -m venv venv
.\venv\Scripts\Activate.ps1
pip install -r requirements.txt
copy .env.example .env
```

Install frontend dependencies:

```powershell
cd frontend
npm install
cd ..
```

Configure `.env` with your credentials:

```env
GEMINI_API_KEY=your_gemini_api_key
GEMINI_MODEL=gemini-3.5-flash-lite

# Optional integrations
DATABASE_URL=postgresql://user:pass@host/dbname?sslmode=require
CLOUDINARY_URL=cloudinary://api_key:api_secret@cloud_name
CLOUDINARY_FOLDER=timect/admin/products
```

> Get a Gemini API key from [Google AI Studio](https://aistudio.google.com/apikey).

### 2. Run the Application

#### Development Mode (Backend + Frontend Dev Server)

Run both commands in **two separate terminals** from the project root:

**Terminal 1 — Backend (FastAPI on port `8000`):**
```powershell
.\venv\Scripts\python.exe -m uvicorn server:app --host 127.0.0.1 --port 8000 --reload
```

**Terminal 2 — Frontend (Vite dev server on port `5173`):**
```powershell
cd frontend
npm run dev
```

Open **`http://127.0.0.1:5173`** (Vite proxies `/api`, `/images-static`, and `/images-trash` to `http://127.0.0.1:8000`).

#### Single-Command Mode (Built Frontend)

If the frontend production bundle is built (`cd frontend; npm run build`), run only the backend:

```powershell
.\venv\Scripts\python.exe server.py
# or double-click run_studio.bat
```

Open **`http://localhost:8000`**.

---

## CLI Pipeline Reference

All core pipeline operations can also be executed headlessly via `build_dataset.py`:

```powershell
# Smoke-test the first 3 images
python build_dataset.py --limit 3

# Run full batch (cached items in cache/*.json are automatically resumed)
python build_dataset.py

# Resize/preprocess images only (no API calls)
python build_dataset.py --preprocess-only

# Ignore cache and force re-analysis
python build_dataset.py --force

# Export flattened CSV for review / re-import edited CSV corrections
python build_dataset.py --export-csv output\review.csv
python import_corrections.py output\review.csv

# Upsert catalog to Neon PostgreSQL (with snapshot rollback)
python build_dataset.py --feed-db
python build_dataset.py --revert-db

# Upload original images to Cloudinary (with snapshot rollback)
python build_dataset.py --upload-images
python build_dataset.py --revert-images

# Map existing Cloudinary URLs to PostgreSQL without re-uploading
python build_dataset.py --map-db-images
python build_dataset.py --revert-db-images

# Optional: export review sheet to Google Sheets
python build_dataset.py --export-sheets
```

---

## Testing

Install dev dependencies and run the unit test suite (`tests/`):

```powershell
pip install -r requirements-dev.txt
.\venv\Scripts\python.exe -m pytest
```

Frontend lint & production build verification:

```powershell
cd frontend
npm run lint
npm run build
```

---

## Project Structure

```text
├── server.py                 # FastAPI server, SSE streaming endpoints & static UI mount
├── batch_manager.py          # Isolated batch staging, lifecycle state & safe commit logic
├── gemini_client.py          # Gemini Vision client, fallback routing, caching & rate limits
├── models.py                 # Pydantic v2 schemas for watch specifications & validation
├── preprocess.py             # Pillow resizing/compression for AI token optimization
├── postprocess.py            # Slug generation, enrichment & DB row formatting
├── spec_normalize.py         # Specification normalization helpers
├── build_dataset.py          # Unified CLI pipeline runner
├── feed_products.py          # Transactional Neon PostgreSQL upsert & snapshot revert
├── upload_images.py          # Cloudinary uploader & snapshot revert
├── map_db_images.py          # Remap Cloudinary URLs into PostgreSQL
├── import_corrections.py     # Patch JSON catalog from edited review CSV
├── sheets_export.py          # CSV & Google Sheets exporter
├── frontend/                 # React 19 + Vite dark-theme catalog studio
│   └── src/
│       ├── pages/            # Dashboard, BatchManager, Catalog, SourceLibrary, Settings
│       ├── components/       # Modals (Scanner, ProductDetail, Confirm), Sidebar, Header
│       └── services/api.js   # REST + SSE client
└── tests/                    # Pytest unit tests for pipeline, models & DB/CDN sync
```
