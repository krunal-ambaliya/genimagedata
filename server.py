"""FastAPI Server for Watch Image Analysis & Catalog Automation.

Exposes REST APIs for:
  - Single/multiple image analysis with Gemini Vision API
  - Cloudinary image uploads
  - Neon Database upsert & catalog fetching
  - Status checks (Gemini, Neon DB, Cloudinary)
"""

from __future__ import annotations

import json
import logging
import os
import shutil
import time
from decimal import Decimal
from pathlib import Path
from typing import Any, Optional

from dotenv import load_dotenv
from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

import config
from batch_manager import BatchManager, get_safe_next_id
from gemini_client import GeminiClient, GeminiError, load_cached
from models import Specification, WatchData, WatchProduct
from postprocess import enrich, make_slug
from preprocess import preprocess_image

load_dotenv()

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("api_server")

app = FastAPI(title="Watch Catalog AI API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

ROOT_DIR = Path(__file__).resolve().parent
IMAGES_DIR = ROOT_DIR / "images"
PROCESSED_DIR = IMAGES_DIR / "processed"
OUTPUT_JSON = ROOT_DIR / "output" / "watches.json"
CACHE_DIR = ROOT_DIR / "cache"
TRASH_DIR = ROOT_DIR / "data" / "trash"
TRASH_META_FILE = TRASH_DIR / "trash_meta.json"

IMAGES_DIR.mkdir(parents=True, exist_ok=True)
PROCESSED_DIR.mkdir(parents=True, exist_ok=True)
TRASH_DIR.mkdir(parents=True, exist_ok=True)

# Mount local images and trash as static files for preview
app.mount("/images-static", StaticFiles(directory=str(IMAGES_DIR)), name="images-static")
app.mount("/images-trash", StaticFiles(directory=str(TRASH_DIR)), name="images-trash")


# -----------------------------------------------------------------------------
# Pydantic Request Models
# -----------------------------------------------------------------------------
class GeminiKeyRequest(BaseModel):
    gemini_key: str


class ImageActionRequest(BaseModel):
    filenames: list[str]


class CloudinaryUploadRequest(BaseModel):
    id: int
    image_filename: str
    prefix: Optional[str] = "timect"


class SaveProductRequest(BaseModel):
    product: dict[str, Any]


class ScanFolderRequest(BaseModel):
    folder_path: str


class ProcessFolderRequest(BaseModel):
    folder_path: Optional[str] = None
    filenames: Optional[list[str]] = None
    limit: Optional[int] = 0
    force: Optional[bool] = False
    auto_cloudinary: Optional[bool] = False
    auto_db: Optional[bool] = False
    delay: Optional[float] = 1.0


class BatchRunRequest(BaseModel):
    limit: Optional[int] = 0
    force: Optional[bool] = False


class CreateBatchRequest(BaseModel):
    name: str
    source_type: Optional[str] = "local_folder"  # "local_folder" | "uploaded_files"
    folder_path: Optional[str] = None
    filenames: Optional[list[str]] = None
    config: Optional[dict[str, Any]] = None


class BatchItemActionRequest(BaseModel):
    item_ids: Optional[list[int]] = None


class UpdateBatchItemRequest(BaseModel):
    product: dict[str, Any]


# -----------------------------------------------------------------------------
# Helpers
# -----------------------------------------------------------------------------
def get_db_connection():
    db_url = os.getenv("DATABASE_URL")
    if not db_url:
        return None
    try:
        import psycopg
        from psycopg.rows import dict_row

        return psycopg.connect(db_url, row_factory=dict_row, connect_timeout=10)
    except Exception as e:
        logger.error(f"DB connection error: {e}")
        return None


def get_next_id() -> int:
    """Safe ID allocation checking Neon DB, watches.json, and existing batches."""
    return get_safe_next_id()


# -----------------------------------------------------------------------------
# Endpoints
# -----------------------------------------------------------------------------
@app.get("/api/status")
def get_status():
    """Return health & configuration status of Gemini, DB, and Cloudinary."""
    gemini_key_set = bool(os.getenv("GEMINI_API_KEY"))
    cloudinary_set = bool(
        os.getenv("CLOUDINARY_CLOUD_NAME")
        and os.getenv("CLOUDINARY_API_KEY")
        and os.getenv("CLOUDINARY_API_SECRET")
    )

    db_connected = False
    db_count = 0
    conn = get_db_connection()
    if conn:
        try:
            with conn.cursor() as cur:
                cur.execute('SELECT COUNT(*) FROM "products";')
                db_count = cur.fetchone()["count"]
            db_connected = True
            conn.close()
        except Exception:
            db_connected = False

    local_images = [
        f.name for f in IMAGES_DIR.glob("*.*") if f.suffix.lower() in {".jpg", ".jpeg", ".png", ".webp"}
    ]

    local_watches_count = 0
    if OUTPUT_JSON.exists():
        try:
            data = json.loads(OUTPUT_JSON.read_text(encoding="utf-8"))
            local_watches_count = len(data)
        except Exception:
            pass

    return {
        "gemini": {
            "configured": gemini_key_set,
            "model": os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite"),
        },
        "database": {
            "connected": db_connected,
            "products_count": db_count,
            "table": "products",
        },
        "cloudinary": {
            "configured": cloudinary_set,
            "cloud_name": os.getenv("CLOUDINARY_CLOUD_NAME", ""),
            "folder": os.getenv("CLOUDINARY_FOLDER", "timect/admin/products"),
        },
        "local": {
            "images_count": len(local_images),
            "catalog_count": local_watches_count,
            "batches_count": len(BatchManager.list_batches()),
        },
    }


@app.post("/api/analyze-image")
async def analyze_image(
    file: UploadFile = File(...),
    custom_id: Optional[int] = Form(None),
    price: Optional[str] = Form("₹0.00"),
):
    """Upload an image file, analyze with Gemini AI, and return structured catalog data."""
    if not os.getenv("GEMINI_API_KEY"):
        raise HTTPException(status_code=400, detail="GEMINI_API_KEY is not configured in .env")

    # Save uploaded file
    filename = file.filename or f"upload_{int(time.time())}.jpg"
    dest_path = IMAGES_DIR / filename
    with open(dest_path, "wb") as buffer:
        shutil.copyfileobj(file.file, buffer)

    # Preprocess image
    proc_path = preprocess_image(dest_path, PROCESSED_DIR / f"{dest_path.stem}.jpg")

    # Analyze with Gemini
    try:
        client = GeminiClient()
        raw_json = client.analyze_watch(proc_path, CACHE_DIR, use_cache=False)
        validated = WatchData.model_validate(raw_json)
    except Exception as exc:
        logger.error(f"Gemini analysis failed: {exc}")
        raise HTTPException(status_code=500, detail=f"AI Analysis Failed: {str(exc)}")

    # Assign ID & enrich
    watch_id = custom_id if custom_id is not None else get_next_id()
    used_slugs: set[str] = set()
    if OUTPUT_JSON.exists():
        try:
            existing = json.loads(OUTPUT_JSON.read_text(encoding="utf-8"))
            used_slugs = {item.get("slug") for item in existing if item.get("slug")}
        except Exception:
            pass

    product = enrich(
        watch_id,
        validated,
        used_slugs,
        price=price or "₹0.00",
        cdn_base_url=config.CDN_BASE_URL,
    )

    result_dict = product.to_db_dict()
    result_dict["source_image"] = filename
    result_dict["local_preview_url"] = f"/images-static/{filename}"

    return result_dict


@app.post("/api/analyze-existing/{filename}")
async def analyze_existing(filename: str, custom_id: Optional[int] = None):
    """Analyze an existing image already present in the images/ folder."""
    dest_path = IMAGES_DIR / filename
    if not dest_path.is_file():
        raise HTTPException(status_code=404, detail=f"Image {filename} not found in images/")

    proc_path = preprocess_image(dest_path, PROCESSED_DIR / f"{dest_path.stem}.jpg")

    try:
        client = GeminiClient()
        raw_json = client.analyze_watch(proc_path, CACHE_DIR, use_cache=True)
        validated = WatchData.model_validate(raw_json)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"AI Analysis Failed: {str(exc)}")

    watch_id = custom_id if custom_id is not None else get_next_id()
    used_slugs: set[str] = set()
    if OUTPUT_JSON.exists():
        try:
            existing = json.loads(OUTPUT_JSON.read_text(encoding="utf-8"))
            used_slugs = {item.get("slug") for item in existing if item.get("slug")}
        except Exception:
            pass

    product = enrich(watch_id, validated, used_slugs, price="₹0.00", cdn_base_url=config.CDN_BASE_URL)
    res = product.to_db_dict()
    res["source_image"] = filename
    res["local_preview_url"] = f"/images-static/{filename}"
    return res


@app.post("/api/cloudinary/upload")
def upload_to_cloudinary(req: CloudinaryUploadRequest):
    """Upload a specific image to Cloudinary and return CDN URL."""
    import cloudinary
    import cloudinary.uploader

    cloud_name = os.getenv("CLOUDINARY_CLOUD_NAME")
    api_key = os.getenv("CLOUDINARY_API_KEY")
    api_secret = os.getenv("CLOUDINARY_API_SECRET")
    folder = os.getenv("CLOUDINARY_FOLDER", "timect/admin/products").strip("/")

    if not (cloud_name and api_key and api_secret):
        raise HTTPException(status_code=400, detail="Cloudinary credentials missing in .env")

    cloudinary.config(cloud_name=cloud_name, api_key=api_key, api_secret=api_secret, secure=True)

    req_p = Path(req.image_filename)
    if req_p.is_file():
        img_path = req_p
    elif (IMAGES_DIR / req.image_filename).is_file():
        img_path = IMAGES_DIR / req.image_filename
    else:
        # Check batch folders for the original source file
        from batch_manager import BATCHES_DIR
        batch_matches = list(BATCHES_DIR.glob(f"*/files/{req_p.name}"))
        if batch_matches and batch_matches[0].is_file():
            img_path = batch_matches[0]
        elif (PROCESSED_DIR / f"{req_p.stem}.jpg").is_file():
            img_path = PROCESSED_DIR / f"{req_p.stem}.jpg"
        else:
            raise HTTPException(status_code=404, detail=f"File {req.image_filename} not found")

    prefix = req.prefix or "timect"
    public_id = f"{prefix}_{req.id}"

    try:
        res = cloudinary.uploader.upload(
            str(img_path),
            folder=folder,
            public_id=public_id,
            overwrite=True,
            invalidate=True,
            resource_type="image",
        )
        return {
            "success": True,
            "secure_url": res["secure_url"],
            "public_id": res["public_id"],
        }
    except Exception as exc:
        logger.error(f"Cloudinary upload failed: {exc}")
        raise HTTPException(status_code=500, detail=str(exc))


@app.post("/api/db/save")
def save_product_to_db(req: SaveProductRequest):
    """Upsert a single product dictionary into Neon DB products table."""
    conn = get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database not connected")

    from feed_products import PRODUCT_COLUMNS, _insert_sql, _reset_id_sequence, _row_values

    product_data = req.product
    try:
        from feed_products import watch_to_row

        row = watch_to_row(product_data)
        row_vals = _row_values(row)
        sql = _insert_sql("products")

        update_clauses = [f'"{c}" = EXCLUDED."{c}"' for c in PRODUCT_COLUMNS if c != "id"]
        upsert_sql = f"{sql}\nON CONFLICT (\"id\") DO UPDATE SET\n" + ",\n".join(update_clauses) + ";"

        with conn.transaction():
            with conn.cursor() as cur:
                cur.execute(upsert_sql, row_vals)
                _reset_id_sequence(cur, "products")

        conn.close()

        # Also update local output/watches.json
        if OUTPUT_JSON.exists():
            try:
                watches = json.loads(OUTPUT_JSON.read_text(encoding="utf-8"))
                found = False
                for idx, w in enumerate(watches):
                    if w.get("id") == product_data.get("id"):
                        watches[idx] = product_data
                        found = True
                        break
                if not found:
                    watches.append(product_data)
                OUTPUT_JSON.write_text(json.dumps(watches, indent=2, ensure_ascii=False), encoding="utf-8")
            except Exception as e:
                logger.warning(f"Could not update watches.json: {e}")

        return {"success": True, "id": product_data.get("id"), "name": product_data.get("name")}
    except Exception as exc:
        if conn:
            conn.close()
        logger.error(f"DB save failed: {exc}")
        raise HTTPException(status_code=500, detail=str(exc))


@app.get("/api/products")
def get_products():
    """Fetch all products from Neon DB (or fallback to output/watches.json)."""
    conn = get_db_connection()
    if conn:
        try:
            with conn.cursor() as cur:
                cur.execute('SELECT * FROM "products" ORDER BY id;')
                rows = cur.fetchall()
            conn.close()
            # Convert decimal ratings to float/str
            for r in rows:
                if isinstance(r.get("rating"), Decimal):
                    r["rating"] = str(r["rating"])
            return {"source": "database", "products": rows}
        except Exception as e:
            logger.warning(f"Failed to query DB, reading from watches.json: {e}")

    if OUTPUT_JSON.exists():
        data = json.loads(OUTPUT_JSON.read_text(encoding="utf-8"))
        return {"source": "local_json", "products": data}

    return {"source": "none", "products": []}


@app.get("/api/images")
def list_local_images():
    """List images in images/ with size, status, and Cloudinary/file date and timestamp."""
    results = []
    if not IMAGES_DIR.exists():
        return results

    import re
    from datetime import datetime

    cloudinary_map = {}

    # 1. Check cloudinary_upload_snapshot.json
    snap_file = ROOT_DIR / "output" / "cloudinary_upload_snapshot.json"
    if snap_file.is_file():
        try:
            snap_data = json.loads(snap_file.read_text(encoding="utf-8"))
            for it in snap_data.get("items", []):
                src = it.get("source")
                url = it.get("secure_url", "")
                m = re.search(r"/v(\d+)/", url)
                ts = int(m.group(1)) if m else None
                if src:
                    cloudinary_map[src] = {"url": url, "timestamp": ts}
        except Exception as e:
            logger.warning(f"Error reading cloudinary snapshot: {e}")

    # 2. Check watch_images.json
    wi_file = ROOT_DIR / "output" / "watch_images.json"
    if wi_file.is_file():
        try:
            wi_data = json.loads(wi_file.read_text(encoding="utf-8"))
            if isinstance(wi_data, list):
                for it in wi_data:
                    name = it.get("image_name")
                    url = it.get("image_url", "")
                    if name and name not in cloudinary_map:
                        m = re.search(r"/v(\d+)/", url)
                        ts = int(m.group(1)) if m else None
                        cloudinary_map[name] = {"url": url, "timestamp": ts}
        except Exception as e:
            logger.warning(f"Error reading watch_images.json: {e}")

    # 3. Check batches
    batches_dir = ROOT_DIR / "data" / "batches"
    if batches_dir.exists():
        for bfile in batches_dir.glob("*/batch.json"):
            try:
                bdata = json.loads(bfile.read_text(encoding="utf-8"))
                for img in bdata.get("images", []):
                    c_url = img.get("cloudinary_url")
                    name = img.get("name")
                    if c_url and name and name not in cloudinary_map:
                        m = re.search(r"/v(\d+)/", c_url)
                        ts = int(m.group(1)) if m else None
                        cloudinary_map[name] = {"url": c_url, "timestamp": ts}
            except Exception:
                pass

    for f in sorted(IMAGES_DIR.glob("*.*")):
        if f.is_file() and f.suffix.lower() in {".jpg", ".jpeg", ".png", ".webp"}:
            cache_file = CACHE_DIR / f"{f.stem}.json"
            c_info = cloudinary_map.get(f.name)
            is_cloudinary = False
            dt = None

            if c_info and c_info.get("timestamp"):
                try:
                    dt = datetime.fromtimestamp(c_info["timestamp"])
                    is_cloudinary = True
                except Exception:
                    pass

            if not dt:
                try:
                    dt = datetime.fromtimestamp(f.stat().st_mtime)
                except Exception:
                    dt = datetime.now()

            date_formatted = dt.strftime("%d/%m/%y")
            time_formatted = dt.strftime("%H:%M:%S")

            results.append({
                "name": f.name,
                "size_kb": round(f.stat().st_size / 1024, 1),
                "is_cached": cache_file.exists(),
                "is_cloudinary": is_cloudinary,
                "cloudinary_url": c_info["url"] if c_info else None,
                "date_formatted": date_formatted,
                "time_formatted": time_formatted,
                "preview_url": f"/images-static/{f.name}",
            })
    return results


# -----------------------------------------------------------------------------
# Gemini Key Management (Persists to .env & runtime environment)
# -----------------------------------------------------------------------------
def update_env_file(key: str, value: str):
    env_file = ROOT_DIR / ".env"
    lines = []
    found = False
    if env_file.exists():
        content = env_file.read_text(encoding="utf-8")
        for line in content.splitlines():
            if line.strip().startswith(f"{key}="):
                lines.append(f"{key}={value}")
                found = True
            else:
                lines.append(line)
    if not found:
        lines.append(f"{key}={value}")
    env_file.write_text("\n".join(lines) + "\n", encoding="utf-8")


@app.get("/api/settings/gemini-key")
def get_gemini_key_status():
    """Return masked Gemini key and configuration status."""
    key = os.getenv("GEMINI_API_KEY", "").strip()
    masked = f"{key[:6]}...{key[-4:]}" if len(key) > 10 else ("***" if key else "")
    return {
        "configured": bool(key),
        "masked_key": masked,
        "model": os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite"),
    }


@app.post("/api/settings/gemini-key")
def set_gemini_key(req: GeminiKeyRequest):
    """Save Gemini key to runtime and persist to .env file."""
    new_key = req.gemini_key.strip()
    if not new_key:
        raise HTTPException(status_code=400, detail="Gemini API key cannot be empty.")
    os.environ["GEMINI_API_KEY"] = new_key
    config.GEMINI_API_KEY = new_key
    try:
        update_env_file("GEMINI_API_KEY", new_key)
    except Exception as e:
        logger.warning(f"Failed to write .env file: {e}")
    masked = f"{new_key[:6]}...{new_key[-4:]}" if len(new_key) > 10 else "***"
    return {"success": True, "masked_key": masked, "message": "Gemini API key saved successfully."}


# -----------------------------------------------------------------------------
# Source Library: Safe Delete to Trash & Undo / Restore
# -----------------------------------------------------------------------------
def load_trash_meta() -> dict[str, Any]:
    if TRASH_META_FILE.is_file():
        try:
            return json.loads(TRASH_META_FILE.read_text(encoding="utf-8"))
        except Exception:
            return {}
    return {}


def save_trash_meta(data: dict[str, Any]):
    TRASH_META_FILE.write_text(json.dumps(data, indent=2), encoding="utf-8")


@app.post("/api/images/delete")
def delete_images(req: ImageActionRequest):
    """Move selected image files from images/ to data/trash/ with undo support."""
    moved = []
    meta = load_trash_meta()
    from datetime import datetime, timezone

    for fname in req.filenames:
        clean_name = Path(fname).name
        src_path = IMAGES_DIR / clean_name
        if src_path.is_file():
            dest_path = TRASH_DIR / clean_name
            shutil.move(str(src_path), str(dest_path))

            # Also move cache file if present
            cache_file = CACHE_DIR / f"{src_path.stem}.json"
            if cache_file.is_file():
                trash_cache = TRASH_DIR / f"{src_path.stem}.json.cache"
                shutil.move(str(cache_file), str(trash_cache))

            now_iso = datetime.now(timezone.utc).isoformat()
            now_dt = datetime.now()
            meta[clean_name] = {
                "deleted_at": now_iso,
                "date_formatted": now_dt.strftime("%d/%m/%y"),
                "time_formatted": now_dt.strftime("%H:%M:%S"),
                "size_kb": round(dest_path.stat().st_size / 1024, 1),
            }
            moved.append(clean_name)

    save_trash_meta(meta)
    return {
        "success": True,
        "deleted_count": len(moved),
        "deleted_files": moved,
        "message": f"Moved {len(moved)} image(s) to Trash. You can undo this anytime.",
    }


@app.get("/api/images/trash")
def list_trash_images():
    """List images currently residing in data/trash/."""
    meta = load_trash_meta()
    results = []
    image_exts = {".jpg", ".jpeg", ".png", ".webp"}
    from datetime import datetime

    for f in sorted(TRASH_DIR.glob("*.*")):
        if f.is_file() and f.suffix.lower() in image_exts:
            item_meta = meta.get(f.name, {})
            d_fmt = item_meta.get("date_formatted")
            t_fmt = item_meta.get("time_formatted")
            if not d_fmt or not t_fmt:
                dt = datetime.fromtimestamp(f.stat().st_mtime)
                d_fmt = dt.strftime("%d/%m/%y")
                t_fmt = dt.strftime("%H:%M:%S")

            results.append({
                "name": f.name,
                "size_kb": item_meta.get("size_kb", round(f.stat().st_size / 1024, 1)),
                "deleted_at": item_meta.get("deleted_at"),
                "date_formatted": d_fmt,
                "time_formatted": t_fmt,
                "preview_url": f"/images-trash/{f.name}",
            })
    return {"trash": results, "count": len(results)}


@app.post("/api/images/restore")
def restore_images(req: ImageActionRequest):
    """Restore selected images from data/trash/ back to images/."""
    restored = []
    meta = load_trash_meta()

    for fname in req.filenames:
        clean_name = Path(fname).name
        trash_path = TRASH_DIR / clean_name
        if trash_path.is_file():
            dest_path = IMAGES_DIR / clean_name
            shutil.move(str(trash_path), str(dest_path))

            # Also restore cache if present
            trash_cache = TRASH_DIR / f"{trash_path.stem}.json.cache"
            if trash_cache.is_file():
                dest_cache = CACHE_DIR / f"{trash_path.stem}.json"
                shutil.move(str(trash_cache), str(dest_cache))

            if clean_name in meta:
                del meta[clean_name]
            restored.append(clean_name)

    save_trash_meta(meta)
    return {
        "success": True,
        "restored_count": len(restored),
        "restored_files": restored,
        "message": f"Restored {len(restored)} image(s) back to library.",
    }


@app.post("/api/images/trash/empty")
def empty_trash(req: Optional[ImageActionRequest] = None):
    """Permanently delete images in data/trash/."""
    meta = load_trash_meta()
    purged = []
    image_exts = {".jpg", ".jpeg", ".png", ".webp"}

    targets = req.filenames if (req and req.filenames) else [f.name for f in TRASH_DIR.glob("*.*") if f.is_file() and f.suffix.lower() in image_exts]

    for fname in targets:
        clean_name = Path(fname).name
        p = TRASH_DIR / clean_name
        if p.is_file():
            p.unlink()
            purged.append(clean_name)
        c = TRASH_DIR / f"{Path(clean_name).stem}.json.cache"
        if c.is_file():
            c.unlink()
        if clean_name in meta:
            del meta[clean_name]

    save_trash_meta(meta)
    return {"success": True, "purged_count": len(purged), "message": f"Permanently deleted {len(purged)} image(s)."}


# -----------------------------------------------------------------------------
# Batch Folder Support (Scan, Upload Folder & Stream Process)
# -----------------------------------------------------------------------------
@app.post("/api/batch/scan-folder")
def scan_local_folder(req: ScanFolderRequest):
    """Scan a local directory on disk for watch image files."""
    folder = Path(req.folder_path.strip().strip('"').strip("'"))
    if not folder.is_dir():
        raise HTTPException(status_code=404, detail=f"Directory '{folder}' does not exist on this machine.")

    image_exts = {".jpg", ".jpeg", ".png", ".webp"}
    images = []
    for item in sorted(folder.iterdir()):
        if item.is_file() and item.suffix.lower() in image_exts:
            images.append({
                "name": item.name,
                "size_kb": round(item.stat().st_size / 1024, 1),
                "full_path": str(item.resolve()),
            })

    return {
        "folder_path": str(folder.resolve()),
        "images_count": len(images),
        "images": images,
    }


@app.post("/api/batch/upload-folder")
async def upload_folder_files(files: list[UploadFile] = File(...)):
    """Upload multiple files from a browser folder picker into images/."""
    uploaded = []
    for file in files:
        if not file.filename:
            continue
        # Use basename in case filename contains relative directory path
        clean_name = Path(file.filename).name
        if Path(clean_name).suffix.lower() not in {".jpg", ".jpeg", ".png", ".webp"}:
            continue

        dest_path = IMAGES_DIR / clean_name
        with open(dest_path, "wb") as buffer:
            shutil.copyfileobj(file.file, buffer)

        uploaded.append({
            "name": clean_name,
            "size_kb": round(dest_path.stat().st_size / 1024, 1),
            "preview_url": f"/images-static/{clean_name}",
        })

    return {"uploaded_count": len(uploaded), "files": uploaded}


# -----------------------------------------------------------------------------
# Dedicated Batch Manager Endpoints (CRUD, Pause, Resume, Cancel, Retry, Commit)
# -----------------------------------------------------------------------------
@app.get("/api/id/next")
def api_get_next_id():
    """Return next safe product ID."""
    return {"next_id": get_safe_next_id()}


@app.get("/api/batches")
def list_batches():
    """List all batches with summary statistics."""
    return {"batches": BatchManager.list_batches()}


@app.post("/api/batches")
def create_batch(req: CreateBatchRequest):
    """Create a new batch job with isolated staging."""
    try:
        batch = BatchManager.create_batch(
            name=req.name,
            source_type=req.source_type or "local_folder",
            folder_path=req.folder_path,
            filenames=req.filenames,
            config_options=req.config,
        )
        return {"success": True, "batch": batch}
    except Exception as exc:
        logger.error(f"Failed to create batch: {exc}")
        raise HTTPException(status_code=400, detail=str(exc))


@app.get("/api/batches/{batch_id}")
def get_batch(batch_id: str):
    """Get full batch data including item status."""
    batch = BatchManager.get_batch(batch_id)
    if not batch:
        raise HTTPException(status_code=404, detail="Batch not found")
    return {"batch": batch}


@app.delete("/api/batches/{batch_id}")
def delete_batch(batch_id: str):
    """Permanently delete a batch and its isolated files."""
    deleted = BatchManager.delete_batch(batch_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Batch not found")
    return {"success": True, "message": f"Batch {batch_id} deleted."}


@app.post("/api/batches/{batch_id}/upload")
async def upload_batch_files(batch_id: str, files: list[UploadFile] = File(...)):
    """Upload browser files into this batch's isolated storage directory (never images/)."""
    try:
        updated_batch = BatchManager.add_uploaded_files(batch_id, files)
        return {"success": True, "batch": updated_batch}
    except Exception as exc:
        logger.error(f"Error uploading files to batch {batch_id}: {exc}")
        raise HTTPException(status_code=400, detail=str(exc))


@app.delete("/api/batches/{batch_id}/items/{item_id}")
def remove_batch_item(batch_id: str, item_id: int):
    """Remove a pending item from the batch."""
    try:
        updated = BatchManager.remove_item(batch_id, item_id)
        return {"success": True, "batch": updated}
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.put("/api/batches/{batch_id}/items/{item_id}")
def update_batch_item(batch_id: str, item_id: int, req: UpdateBatchItemRequest):
    """Update specifications or metadata of an item during review."""
    try:
        updated = BatchManager.update_item_product(batch_id, item_id, req.product)
        return {"success": True, "batch": updated}
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.post("/api/batches/{batch_id}/start")
async def start_batch(batch_id: str, request: Request):
    """Start or run batch streaming execution."""
    batch = BatchManager.get_batch(batch_id)
    if not batch:
        raise HTTPException(status_code=404, detail="Batch not found")
    return StreamingResponse(BatchManager.run_batch_stream(batch_id, request), media_type="text/event-stream")


@app.post("/api/batches/{batch_id}/pause")
def pause_batch(batch_id: str):
    """Request batch execution to pause."""
    BatchManager.pause_batch(batch_id)
    return {"success": True, "message": "Batch pause requested."}


@app.post("/api/batches/{batch_id}/resume")
async def resume_batch(batch_id: str, request: Request):
    """Resume execution of a paused or stopped batch."""
    return StreamingResponse(BatchManager.run_batch_stream(batch_id, request), media_type="text/event-stream")


@app.post("/api/batches/{batch_id}/cancel")
def cancel_specific_batch(batch_id: str):
    """Cancel execution of a specific batch."""
    BatchManager.cancel_batch(batch_id)
    return {"success": True, "message": f"Batch {batch_id} cancelled."}


@app.post("/api/batches/{batch_id}/retry")
def retry_batch_failed(batch_id: str):
    """Reset failed items in a batch back to pending."""
    try:
        updated = BatchManager.retry_failed(batch_id)
        return {"success": True, "batch": updated}
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.post("/api/batches/{batch_id}/verify-commit")
def verify_batch_commit(batch_id: str, req: BatchItemActionRequest):
    """Dry-run verification before database commit: checks existing IDs and slug conflicts."""
    try:
        report = BatchManager.verify_db_commit(batch_id, req.item_ids)
        return report
    except Exception as exc:
        logger.error(f"Error in verify_batch_commit: {exc}")
        raise HTTPException(status_code=400, detail=str(exc))


@app.post("/api/batches/{batch_id}/commit-db")
def commit_batch_to_db(batch_id: str, req: BatchItemActionRequest):
    """Commit analyzed products to Neon database using transactions."""
    try:
        result = BatchManager.commit_to_db(batch_id, req.item_ids)
        return result
    except Exception as exc:
        logger.error(f"DB commit error: {exc}")
        raise HTTPException(status_code=500, detail=str(exc))


@app.post("/api/batches/{batch_id}/commit-cloudinary")
def commit_batch_cloudinary(batch_id: str, req: BatchItemActionRequest):
    """Upload analyzed product images to Cloudinary."""
    try:
        result = BatchManager.upload_to_cloudinary(batch_id, req.item_ids)
        return result
    except Exception as exc:
        logger.error(f"Cloudinary upload error: {exc}")
        raise HTTPException(status_code=500, detail=str(exc))


@app.get("/api/batches/{batch_id}/images/{filename}")
def get_batch_image(batch_id: str, filename: str):
    """Serve image preview from batch isolated storage or source folder."""
    import urllib.parse
    clean_name = urllib.parse.unquote(filename).strip()

    batch = BatchManager.get_batch(batch_id)
    if not batch:
        raise HTTPException(status_code=404, detail="Batch not found")

    from batch_manager import BATCHES_DIR

    # 1. Check batch private folder
    batch_files_dir = BATCHES_DIR / batch_id / "files"
    if batch_files_dir.is_dir():
        for candidate in (clean_name, filename):
            target = batch_files_dir / candidate
            if target.is_file():
                return FileResponse(target)
        target_stem = Path(clean_name).stem.lower()
        for f in batch_files_dir.iterdir():
            if f.is_file() and f.stem.lower() == target_stem:
                return FileResponse(f)

    # 2. Check local folder
    if batch.get("folder_path"):
        folder = Path(batch["folder_path"])
        if folder.is_dir():
            for candidate in (clean_name, filename):
                target = folder / candidate
                if target.is_file():
                    return FileResponse(target)
            target_stem = Path(clean_name).stem.lower()
            for f in folder.iterdir():
                if f.is_file() and f.stem.lower() == target_stem:
                    return FileResponse(f)

    # 3. Check IMAGES_DIR
    for candidate in (clean_name, filename):
        proj_file = IMAGES_DIR / candidate
        if proj_file.is_file():
            return FileResponse(proj_file)
    target_stem = Path(clean_name).stem.lower()
    for f in IMAGES_DIR.iterdir():
        if f.is_file() and f.stem.lower() == target_stem:
            return FileResponse(f)

    raise HTTPException(status_code=404, detail="Image file not found")


@app.get("/api/batches/{batch_id}/export")
def export_batch_products(batch_id: str, format: str = "json"):
    """Export completed products from a batch as JSON or CSV."""
    batch = BatchManager.get_batch(batch_id)
    if not batch:
        raise HTTPException(status_code=404, detail="Batch not found")

    products = [img["product_data"] for img in batch.get("images", []) if img.get("product_data")]

    if format.lower() == "csv":
        import csv
        import io
        from fastapi.responses import Response

        output = io.StringIO()
        fieldnames = ["id", "name", "brand", "price", "gender", "title", "subtitle", "image"]
        writer = csv.DictWriter(output, fieldnames=fieldnames, extrasaction="ignore")
        writer.writeheader()
        for p in products:
            writer.writerow(p)

        return Response(
            content=output.getvalue(),
            media_type="text/csv",
            headers={"Content-Disposition": f"attachment; filename={batch_id}_products.csv"}
        )

    return {"batch_id": batch_id, "batch_name": batch["name"], "count": len(products), "products": products}


# -----------------------------------------------------------------------------
# Diagnostic / Connection Testing Endpoints
# -----------------------------------------------------------------------------
@app.post("/api/test/gemini")
def test_gemini_connection():
    """Verify Gemini API key and model availability."""
    key = os.getenv("GEMINI_API_KEY")
    if not key:
        return {"success": False, "message": "GEMINI_API_KEY is not set in .env"}
    try:
        from google import genai
        client = genai.Client(api_key=key)
        model = os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite")
        resp = client.models.generate_content(
            model=model,
            contents="Ping. Respond with 'PONG'.",
        )
        return {"success": True, "model": model, "response": resp.text.strip() if resp.text else "OK"}
    except Exception as e:
        return {"success": False, "error": str(e)}


@app.post("/api/test/database")
def test_db_connection():
    """Verify Neon PostgreSQL connectivity and return table row count."""
    conn = get_db_connection()
    if not conn:
        return {"success": False, "message": "Failed to connect to Neon PostgreSQL. Check DATABASE_URL."}
    try:
        with conn.cursor() as cur:
            cur.execute('SELECT COUNT(*) FROM "products";')
            count = cur.fetchone()["count"]
        conn.close()
        return {"success": True, "table": "products", "row_count": count}
    except Exception as e:
        if conn:
            conn.close()
        return {"success": False, "error": str(e)}


@app.post("/api/test/cloudinary")
def test_cloudinary_connection():
    """Verify Cloudinary credentials."""
    cloud_name = os.getenv("CLOUDINARY_CLOUD_NAME")
    api_key = os.getenv("CLOUDINARY_API_KEY")
    api_secret = os.getenv("CLOUDINARY_API_SECRET")
    folder = os.getenv("CLOUDINARY_FOLDER", "timect/admin/products")
    if not (cloud_name and api_key and api_secret):
        return {"success": False, "message": "Cloudinary credentials missing in .env"}
    try:
        import cloudinary
        import cloudinary.api
        cloudinary.config(cloud_name=cloud_name, api_key=api_key, api_secret=api_secret, secure=True)
        res = cloudinary.api.ping()
        return {"success": True, "cloud_name": cloud_name, "folder": folder, "status": res.get("status")}
    except Exception as e:
        return {"success": False, "error": str(e)}


BATCH_CANCELLED = False


@app.post("/api/batch/cancel")
def cancel_batch():
    """Flag active batch process to cancel immediately."""
    global BATCH_CANCELLED
    BATCH_CANCELLED = True
    logger.info("Batch cancellation requested by user via /api/batch/cancel")
    return {"success": True, "message": "Batch cancellation requested."}


@app.post("/api/batch/process-stream")
async def process_batch_stream(req: ProcessFolderRequest, request: Request):
    """Stream live Gemini analysis, Cloudinary upload, and DB upsert for a folder."""
    import asyncio

    global BATCH_CANCELLED
    BATCH_CANCELLED = False

    source_dir = Path(req.folder_path.strip().strip('"').strip("'")) if req.folder_path else IMAGES_DIR
    if not source_dir.is_dir():
        raise HTTPException(status_code=404, detail=f"Directory '{source_dir}' not found.")

    image_exts = {".jpg", ".jpeg", ".png", ".webp"}
    if req.filenames and len(req.filenames) > 0:
        sources = [
            source_dir / Path(fname).name
            for fname in req.filenames
            if (source_dir / Path(fname).name).is_file()
            and (source_dir / Path(fname).name).suffix.lower() in image_exts
        ]
    else:
        sources = [f for f in sorted(source_dir.iterdir()) if f.is_file() and f.suffix.lower() in image_exts]

    if req.limit and req.limit > 0:
        sources = sources[: req.limit]

    total = len(sources)

    async def generate_events():
        global BATCH_CANCELLED
        yield f"data: {json.dumps({'type': 'start', 'total': total, 'folder': str(source_dir)})}\n\n"

        if total == 0:
            yield f"data: {json.dumps({'type': 'complete', 'total': 0, 'success': 0, 'failed': 0})}\n\n"
            return

        client = GeminiClient()
        success_count = 0
        failed_count = 0

        # Load existing catalog
        existing_watches = []
        used_slugs = set()
        if OUTPUT_JSON.exists():
            try:
                existing_watches = json.loads(OUTPUT_JSON.read_text(encoding="utf-8"))
                used_slugs = {w.get("slug") for w in existing_watches if w.get("slug")}
            except Exception:
                pass

        current_id = get_next_id()

        for idx, source in enumerate(sources, start=1):
            # Check for cancellation before starting an image
            if BATCH_CANCELLED or await request.is_disconnected():
                logger.info(f"Batch cancelled before item {idx}/{total}")
                yield f"data: {json.dumps({'type': 'cancelled', 'index': idx - 1, 'total': total, 'message': 'Process cancelled by user'})}\n\n"
                break

            yield f"data: {json.dumps({'type': 'item_start', 'index': idx, 'total': total, 'filename': source.name})}\n\n"

            try:
                # 1. Preprocess
                proc_path = PROCESSED_DIR / f"{source.stem}.jpg"
                await asyncio.to_thread(preprocess_image, source, proc_path)

                if BATCH_CANCELLED or await request.is_disconnected():
                    logger.info(f"Batch cancelled after preprocessing {source.name}")
                    yield f"data: {json.dumps({'type': 'cancelled', 'index': idx - 1, 'total': total, 'message': 'Process cancelled by user'})}\n\n"
                    break

                # 2. Analyze with Gemini
                use_cache = not req.force
                raw_json = await asyncio.to_thread(client.analyze_watch, proc_path, CACHE_DIR, use_cache=use_cache)
                validated = WatchData.model_validate(raw_json)

                if BATCH_CANCELLED or await request.is_disconnected():
                    logger.info(f"Batch cancelled after analyzing {source.name}")
                    yield f"data: {json.dumps({'type': 'cancelled', 'index': idx - 1, 'total': total, 'message': 'Process cancelled by user'})}\n\n"
                    break

                # 3. Enrich product
                product = enrich(
                    current_id,
                    validated,
                    used_slugs,
                    price="₹0.00",
                    cdn_base_url=config.CDN_BASE_URL,
                )
                product_dict = product.to_db_dict()
                product_dict["source_image"] = source.name

                # 4. Optional Cloudinary upload
                cloudinary_url = None
                if req.auto_cloudinary:
                    try:
                        import cloudinary.uploader
                        folder = os.getenv("CLOUDINARY_FOLDER", "timect/admin/products").strip("/")
                        public_id = f"timect_{current_id}"
                        res = await asyncio.to_thread(
                            cloudinary.uploader.upload,
                            str(source if source.is_file() else proc_path),
                            folder=folder,
                            public_id=public_id,
                            overwrite=True,
                            invalidate=True,
                            resource_type="image",
                        )
                        cloudinary_url = res.get("secure_url")
                        if cloudinary_url:
                            product_dict["image"] = cloudinary_url
                            product_dict["images"] = [cloudinary_url]
                    except Exception as cl_err:
                        logger.warning(f"Cloudinary auto-upload failed for {source.name}: {cl_err}")

                # 5. Optional Neon DB save
                db_saved = False
                if req.auto_db:
                    try:
                        conn = get_db_connection()
                        if conn:
                            from feed_products import PRODUCT_COLUMNS, _insert_sql, _reset_id_sequence, _row_values, watch_to_row
                            row = watch_to_row(product_dict)
                            row_vals = _row_values(row)
                            sql = _insert_sql("products")
                            update_clauses = [f'"{c}" = EXCLUDED."{c}"' for c in PRODUCT_COLUMNS if c != "id"]
                            upsert_sql = f"{sql}\nON CONFLICT (\"id\") DO UPDATE SET\n" + ",\n".join(update_clauses) + ";"
                            with conn.transaction():
                                with conn.cursor() as cur:
                                    cur.execute(upsert_sql, row_vals)
                                    _reset_id_sequence(cur, "products")
                            conn.close()
                            db_saved = True
                    except Exception as db_err:
                        logger.warning(f"Neon DB auto-save failed for {source.name}: {db_err}")

                # Append to local watches list
                existing_watches.append(product_dict)
                current_id += 1
                success_count += 1

                yield f"data: {json.dumps({
                    'type': 'item_success',
                    'index': idx,
                    'total': total,
                    'filename': source.name,
                    'product_id': product_dict['id'],
                    'product_name': product_dict['name'],
                    'brand': product_dict['brand'],
                    'cloudinary_url': cloudinary_url,
                    'db_saved': db_saved,
                })}\n\n"

            except Exception as exc:
                failed_count += 1
                logger.error(f"Error processing {source.name}: {exc}")
                yield f"data: {json.dumps({
                    'type': 'item_error',
                    'index': idx,
                    'total': total,
                    'filename': source.name,
                    'error': str(exc),
                })}\n\n"

            if req.delay and req.delay > 0:
                # Responsive delay checks for cancellation every 100ms
                steps = max(1, int(req.delay * 10))
                for _ in range(steps):
                    if BATCH_CANCELLED or await request.is_disconnected():
                        break
                    await asyncio.sleep(req.delay / steps)

        # Save updated watches.json
        try:
            OUTPUT_JSON.write_text(json.dumps(existing_watches, indent=2, ensure_ascii=False), encoding="utf-8")
        except Exception as e:
            logger.warning(f"Failed to update watches.json at end of batch: {e}")

        if not BATCH_CANCELLED and not await request.is_disconnected():
            yield f"data: {json.dumps({
                'type': 'complete',
                'total': total,
                'success': success_count,
                'failed': failed_count,
            })}\n\n"

    return StreamingResponse(generate_events(), media_type="text/event-stream")


# -----------------------------------------------------------------------------
# Mount Built React Frontend (Single-command deployment)
# -----------------------------------------------------------------------------
FRONTEND_DIST = ROOT_DIR / "frontend" / "dist"
if FRONTEND_DIST.exists():
    app.mount("/assets", StaticFiles(directory=str(FRONTEND_DIST / "assets")), name="assets")

    @app.get("/{full_path:path}")
    def serve_frontend(full_path: str):
        if (
            full_path.startswith("api")
            or full_path.startswith("images-static")
            or full_path.startswith("images-trash")
        ):
            raise HTTPException(status_code=404, detail="Not Found")
        target = FRONTEND_DIST / full_path
        if target.is_file():
            return FileResponse(target)
        return FileResponse(FRONTEND_DIST / "index.html")


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("server:app", host="127.0.0.1", port=8000, reload=True)
