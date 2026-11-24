# Watch Image → JSON Pipeline & AI Automation Studio

Convert wrist-watch photos into a structured catalog using Gemini 3.5 Flash-Lite, upload to Cloudinary, and sync with Neon PostgreSQL.

## 🚀 Quick Start (Web App & API)

Run the full web app (FastAPI backend + React frontend) in **one command**:

```powershell
.\venv\Scripts\python.exe server.py
# or simply double-click run_studio.bat
```
Then open: **`http://localhost:8000`**

### Features of the Web Studio:
1. **AI Image Scanner:** Drag-and-drop or upload any watch photo to extract full specifications, case dimension, movement type, strap details, and title in seconds.
2. **Interactive Catalog Editor:** Review & customize prices, tags, and descriptions directly before saving.
3. **1-Click Integrations:**
   - ☁️ Upload to Cloudinary (`timect/admin/products`)
   - 💾 Save / Upsert to Neon DB `products` table
   - 📥 Export individual JSON records
4. **Live Database Catalog Explorer:** Search and view all 52 products live in your Neon DB.
5. **Source Image Library:** Browse and scan from your local `images/` directory.

---

## Setup

```powershell
cd D:\all\websites\work\genimagedata
python -m venv venv
.\venv\Scripts\Activate.ps1
pip install -r requirements.txt
copy .env.example .env
```

Add a free Gemini key from [Google AI Studio](https://aistudio.google.com/apikey) to `.env`:

```
GEMINI_API_KEY=your_key_here
GEMINI_MODEL=gemini-3.5-flash-lite
```

Gemini 2.5 models are blocked for new API keys. Leave `GEMINI_MODEL` unset (or use `gemini-3.5-flash-lite`); the client remaps retired names and falls back automatically.

Drop source photos into `images/` (`image_01.jpg` … `image_50.jpg` or any names).

## Run

```powershell
# smoke-test the first 3 images
python build_dataset.py --limit 3

# full batch
python build_dataset.py

# resize only
python build_dataset.py --preprocess-only

# ignore cache and re-call Gemini
python build_dataset.py --force

# review CSV
python build_dataset.py --export-csv output\review.csv

# rebuild the id → original image map from existing output
python build_dataset.py --map-images

# upsert watches.json into the Neon products table (snapshots overwritten rows)
python build_dataset.py --feed-db

# undo the last feed
python build_dataset.py --revert-db

# upload local images to Cloudinary as timect_{id}
python build_dataset.py --upload-images

# delete that Cloudinary upload and restore previous URLs
python build_dataset.py --revert-images

#remap the images to DB query only without reupload
python build_dataset.py --map-db-images

python build_dataset.py --revert-db-images
```

Resume is the default: cached files in `cache/{stem}.json` skip the API. A mid-run crash can be continued by running the same command again.

## Output

| Path | What it is |
|---|---|
| `output/watches.json` | Combined catalog (one object per watch) |
| `output/watch_images.json` | Slim map: watch `id` → original image filename + catalog image URL |
| `output/manifest.json` | id / slug / source filename / status |
| `output/review.csv` | Flattened columns for human review (if requested) |
| `cache/*.json` | Raw validated-ready AI JSON per image |
| `logs/errors.jsonl` | Per-image failures |

Dummy fields (`id`, `slug`, `price`, Cloudinary-style `image` URLs, flags) are generated locally. Everything visually inferable comes from Gemini and is coerced through the Pydantic schema in `models.py`.

Re-import a corrected review CSV:

```powershell
python import_corrections.py output\review.csv
```

Rows match on `slug`. Only non-empty cells overwrite the JSON.

## Neon products table

Set `DATABASE_URL` in `.env` to your Neon connection string (see `.env.example`).

```powershell
python build_dataset.py --feed-db
python build_dataset.py --revert-db
```

`--feed-db` writes `output/watches.json` into `products` with the same columns as the live table (`id`, `slug`, flags, `price`, jsonb `sizes`/`images`/`variants`/`specifications`, etc.). Existing rows that share an `id` or `slug` are saved to `output/products_feed_snapshot.json` first. `--revert-db` deletes the fed ids and restores that snapshot.

Same actions as a standalone script:

```powershell
python feed_products.py
python feed_products.py --revert
```

`--force` replaces an existing snapshot if you feed again without reverting.

Map already-uploaded Cloudinary URLs onto `products.image` / `products.images` (does not upload):

```powershell
python build_dataset.py --map-db-images
python build_dataset.py --revert-db-images
```

That writes `output/map_product_images.sql` and applies the same `UPDATE`s. Revert restores the previous image columns.

## Cloudinary images

Set `CLOUDINARY_URL` (or `CLOUDINARY_CLOUD_NAME` / `CLOUDINARY_API_KEY` / `CLOUDINARY_API_SECRET`) in `.env`. Uploads are named `{prefix}_{id}` — default `timect_0`, `timect_1`, … — under `CLOUDINARY_FOLDER` (`timect/admin/products` by default).

```powershell
python build_dataset.py --upload-images
python build_dataset.py --revert-images
```

`--upload-images` sends the original file from `images/` (falling back to `images/processed/`), writes the Cloudinary URL into `watches.json` and `watch_images.json`, and stores a snapshot at `output/cloudinary_upload_snapshot.json`. `--revert-images` destroys those public IDs and restores the previous URLs.

Standalone:

```powershell
python upload_images.py
python upload_images.py --revert
```

## Optional Google Sheets

1. Create a GCP service account, share a sheet with that email, save the JSON key.
2. Set `GOOGLE_SHEETS_CREDENTIALS` and `GOOGLE_SHEETS_SPREADSHEET` in `.env`.
3. Run `python build_dataset.py --export-sheets`.

## Layout

```
images/                  source photos
images/processed/        resized JPEGs (max 1024px)
output/watches.json
output/watch_images.json
cache/
models.py                Pydantic schema
gemini_client.py         retries, cache, JSON extraction
preprocess.py            Pillow resize/compress
postprocess.py           slug / price / image URLs
build_dataset.py         main CLI
feed_products.py         watches.json → Neon products (+ revert)
upload_images.py         local images → Cloudinary as timect_{id} (+ revert)
map_db_images.py         existing Cloudinary URLs → Neon products.image (+ revert)
sheets_export.py         CSV + Sheets flatten
import_corrections.py    CSV → JSON patch
```
