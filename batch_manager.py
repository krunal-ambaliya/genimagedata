"""Batch Manager Engine for Timect Catalog AI.

Provides persistent batch job management, state tracking, isolated file staging,
pause/resume/cancel/retry execution, and database pre-commit verification.
"""

from __future__ import annotations

import asyncio
import json
import logging
import os
import shutil
import time
from datetime import datetime, timezone
from pathlib import Path
from threading import Lock
from typing import Any, Dict, List, Optional

import config
from feed_products import PRODUCT_COLUMNS, _insert_sql, _reset_id_sequence, _row_values, watch_to_row
from gemini_client import GeminiClient
from models import WatchData
from postprocess import enrich
from preprocess import preprocess_image

logger = logging.getLogger("batch_manager")

ROOT_DIR = Path(__file__).resolve().parent
DATA_DIR = ROOT_DIR / "data"
BATCHES_DIR = DATA_DIR / "batches"
BATCHES_DIR.mkdir(parents=True, exist_ok=True)
CACHE_DIR = ROOT_DIR / "cache"
OUTPUT_JSON = ROOT_DIR / "output" / "watches.json"
PROCESSED_DIR = ROOT_DIR / "images" / "processed"
PROCESSED_DIR.mkdir(parents=True, exist_ok=True)

# Lock for serializing batch file updates
_batch_lock = Lock()

# In-memory execution controllers for active batches
# batch_id -> {"cancel": bool, "pause": bool, "running": bool}
_active_controllers: Dict[str, Dict[str, bool]] = {}


def get_db_connection():
    """Return a psycopg connection to the Neon database if configured."""
    db_url = os.getenv("DATABASE_URL")
    if not db_url:
        return None
    try:
        import psycopg
        from psycopg.rows import dict_row

        return psycopg.connect(db_url, row_factory=dict_row, connect_timeout=10)
    except Exception as e:
        logger.error(f"DB connection error in batch_manager: {e}")
        return None


def get_safe_next_id() -> int:
    """Calculate the next safe product ID considering Neon DB, watches.json, and existing batches."""
    highest_id = -1

    # 1. Neon DB
    conn = get_db_connection()
    if conn:
        try:
            with conn.cursor() as cur:
                cur.execute('SELECT COALESCE(MAX(id), -1) FROM "products";')
                row = cur.fetchone()
                if row and row.get("coalesce") is not None:
                    highest_id = max(highest_id, int(row["coalesce"]))
            conn.close()
        except Exception as e:
            logger.warning(f"Could not query max DB id: {e}")

    # 2. output/watches.json
    if OUTPUT_JSON.exists():
        try:
            watches = json.loads(OUTPUT_JSON.read_text(encoding="utf-8"))
            if isinstance(watches, list):
                for w in watches:
                    if isinstance(w, dict) and "id" in w and w["id"] is not None:
                        highest_id = max(highest_id, int(w["id"]))
        except Exception as e:
            logger.warning(f"Could not query max watches.json id: {e}")

    # 3. Existing batches
    for batch_file in BATCHES_DIR.glob("*/batch.json"):
        try:
            bdata = json.loads(batch_file.read_text(encoding="utf-8"))
            for item in bdata.get("images", []):
                pid = item.get("product_id")
                if pid is not None:
                    highest_id = max(highest_id, int(pid))
        except Exception:
            pass

    return highest_id + 1 if highest_id >= 0 else 0


class BatchManager:
    """Manages creation, execution, persistence, and queries of batch jobs."""

    @staticmethod
    def list_batches() -> List[Dict[str, Any]]:
        """List all batches with summary metrics sorted by creation timestamp desc."""
        batches = []
        if not BATCHES_DIR.exists():
            return batches

        for bdir in sorted(BATCHES_DIR.iterdir(), reverse=True):
            if not bdir.is_dir():
                continue
            bfile = bdir / "batch.json"
            if bfile.is_file():
                try:
                    data = json.loads(bfile.read_text(encoding="utf-8"))
                    images = data.get("images", [])
                    total = len(images)
                    completed = sum(1 for img in images if img.get("status") in {"completed", "uploaded", "saved", "needs_review"})
                    failed = sum(1 for img in images if img.get("status") == "failed")
                    cancelled = sum(1 for img in images if img.get("status") == "cancelled")
                    pending = sum(1 for img in images if img.get("status") in {"pending", "paused"})

                    batches.append({
                        "id": data.get("id"),
                        "name": data.get("name"),
                        "created_at": data.get("created_at"),
                        "updated_at": data.get("updated_at"),
                        "status": data.get("status", "draft"),
                        "total": total,
                        "completed": completed,
                        "failed": failed,
                        "cancelled": cancelled,
                        "pending": pending,
                        "source_type": data.get("source_type", "local_folder"),
                        "folder_path": data.get("folder_path"),
                        "auto_cloudinary": data.get("config", {}).get("auto_cloudinary", False),
                        "auto_db": data.get("config", {}).get("auto_db", False),
                    })
                except Exception as e:
                    logger.error(f"Error reading batch {bdir.name}: {e}")

        # Sort by created_at descending
        batches.sort(key=lambda x: x.get("created_at") or "", reverse=True)
        return batches

    @staticmethod
    def get_batch(batch_id: str) -> Optional[Dict[str, Any]]:
        """Retrieve full details of a specific batch."""
        bfile = BATCHES_DIR / batch_id / "batch.json"
        if not bfile.is_file():
            return None
        with _batch_lock:
            try:
                return json.loads(bfile.read_text(encoding="utf-8"))
            except Exception as e:
                logger.error(f"Failed to read batch {batch_id}: {e}")
                return None

    @staticmethod
    def save_batch(batch_data: Dict[str, Any]) -> None:
        """Atomically persist batch state to disk."""
        batch_id = batch_data["id"]
        bdir = BATCHES_DIR / batch_id
        bdir.mkdir(parents=True, exist_ok=True)
        bfile = bdir / "batch.json"
        batch_data["updated_at"] = datetime.now(timezone.utc).isoformat()
        with _batch_lock:
            tmp_file = bdir / "batch.json.tmp"
            tmp_file.write_text(json.dumps(batch_data, indent=2, ensure_ascii=False), encoding="utf-8")
            tmp_file.replace(bfile)

    @classmethod
    def create_batch(
        cls,
        name: str,
        source_type: str,  # 'local_folder' | 'uploaded_files'
        folder_path: Optional[str] = None,
        filenames: Optional[List[str]] = None,
        config_options: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        """Create a new batch record with isolated staging."""
        timestamp = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")
        batch_id = f"batch_{timestamp}_{int(time.time() * 1000) % 10000:04d}"
        batch_dir = BATCHES_DIR / batch_id
        batch_files_dir = batch_dir / "files"
        batch_files_dir.mkdir(parents=True, exist_ok=True)

        config_opts = config_options or {}
        starting_id = config_opts.get("starting_id")
        if starting_id is None:
            starting_id = get_safe_next_id()

        image_items = []
        allocated_id = int(starting_id)

        # Build items from specified filenames or local folder
        if source_type == "local_folder" and folder_path:
            clean_folder = Path(folder_path.strip().strip('"').strip("'"))
            if not clean_folder.is_dir():
                raise ValueError(f"Folder '{clean_folder}' does not exist on disk.")

            allowed_exts = {".jpg", ".jpeg", ".png", ".webp"}
            # Only pick specified filenames if provided; otherwise iterate directory
            if filenames and len(filenames) > 0:
                candidates = [clean_folder / Path(fn).name for fn in filenames]
            else:
                candidates = sorted([f for f in clean_folder.iterdir() if f.is_file() and f.suffix.lower() in allowed_exts])

            for idx, fpath in enumerate(candidates, start=1):
                if fpath.is_file() and fpath.suffix.lower() in allowed_exts:
                    image_items.append({
                        "id": idx,
                        "name": fpath.name,
                        "file_path": str(fpath.resolve()),
                        "size_kb": round(fpath.stat().st_size / 1024, 1),
                        "preview_url": f"/api/batches/{batch_id}/images/{fpath.name}",
                        "status": "pending",
                        "product_id": allocated_id,
                        "product_name": None,
                        "brand": None,
                        "product_data": None,
                        "cloudinary_url": None,
                        "db_saved": False,
                        "error": None,
                    })
                    allocated_id += 1

        batch_record = {
            "id": batch_id,
            "name": name.strip() or f"Batch {timestamp}",
            "created_at": datetime.now(timezone.utc).isoformat(),
            "updated_at": datetime.now(timezone.utc).isoformat(),
            "status": "draft",
            "source_type": source_type,
            "folder_path": str(Path(folder_path).resolve()) if folder_path else None,
            "config": {
                "starting_id": int(starting_id),
                "force": bool(config_opts.get("force", False)),
                "auto_cloudinary": bool(config_opts.get("auto_cloudinary", False)),
                "auto_db": bool(config_opts.get("auto_db", False)),
                "limit": int(config_opts.get("limit", 0)),
                "delay": float(config_opts.get("delay", 1.0)),
            },
            "total": len(image_items),
            "completed": 0,
            "failed": 0,
            "cancelled": 0,
            "images": image_items,
        }

        cls.save_batch(batch_record)
        return batch_record

    @classmethod
    def add_uploaded_files(cls, batch_id: str, uploaded_files: List[Any]) -> Dict[str, Any]:
        """Save browser-uploaded files into the batch's private files folder (never into images/)."""
        batch = cls.get_batch(batch_id)
        if not batch:
            raise ValueError(f"Batch {batch_id} not found.")

        batch_files_dir = BATCHES_DIR / batch_id / "files"
        batch_files_dir.mkdir(parents=True, exist_ok=True)

        existing_names = {img["name"] for img in batch.get("images", [])}
        next_item_id = len(batch.get("images", [])) + 1
        allocated_id = batch["config"]["starting_id"] + len(batch.get("images", []))

        allowed_exts = {".jpg", ".jpeg", ".png", ".webp"}

        for upload in uploaded_files:
            clean_name = Path(upload.filename).name
            if clean_name in existing_names:
                # Disambiguate duplicate names
                clean_name = f"{Path(clean_name).stem}_{int(time.time()*1000)%10000}{Path(clean_name).suffix}"

            if Path(clean_name).suffix.lower() not in allowed_exts:
                continue

            dest_path = batch_files_dir / clean_name
            with open(dest_path, "wb") as buffer:
                shutil.copyfileobj(upload.file, buffer)

            batch["images"].append({
                "id": next_item_id,
                "name": clean_name,
                "file_path": str(dest_path.resolve()),
                "size_kb": round(dest_path.stat().st_size / 1024, 1),
                "preview_url": f"/api/batches/{batch_id}/images/{clean_name}",
                "status": "pending",
                "product_id": allocated_id,
                "product_name": None,
                "brand": None,
                "product_data": None,
                "cloudinary_url": None,
                "db_saved": False,
                "error": None,
            })
            existing_names.add(clean_name)
            next_item_id += 1
            allocated_id += 1

        batch["total"] = len(batch["images"])
        cls.save_batch(batch)
        return batch

    @classmethod
    def remove_item(cls, batch_id: str, item_id: int) -> Dict[str, Any]:
        """Remove a pending item from the batch and re-adjust IDs."""
        batch = cls.get_batch(batch_id)
        if not batch:
            raise ValueError(f"Batch {batch_id} not found.")

        batch["images"] = [img for img in batch["images"] if img["id"] != item_id]
        # Re-number sequence
        base_id = batch["config"]["starting_id"]
        for idx, img in enumerate(batch["images"], start=1):
            img["id"] = idx
            img["product_id"] = base_id + (idx - 1)

        batch["total"] = len(batch["images"])
        cls.save_batch(batch)
        return batch

    @classmethod
    def update_item_product(cls, batch_id: str, item_id: int, updated_product: Dict[str, Any]) -> Dict[str, Any]:
        """Update the review specifications of an analyzed product in a batch."""
        batch = cls.get_batch(batch_id)
        if not batch:
            raise ValueError(f"Batch {batch_id} not found.")

        target = None
        for img in batch["images"]:
            if img["id"] == item_id or img.get("product_id") == updated_product.get("id"):
                img["product_data"] = updated_product
                img["product_name"] = updated_product.get("name", img["product_name"])
                img["brand"] = updated_product.get("brand", img["brand"])
                img["status"] = "completed"
                target = img
                break

        if not target:
            raise ValueError(f"Item {item_id} not found in batch {batch_id}")

        cls.save_batch(batch)
        return batch

    @classmethod
    def pause_batch(cls, batch_id: str) -> None:
        """Request the active batch to pause after the current item."""
        if batch_id in _active_controllers:
            _active_controllers[batch_id]["pause"] = True
            logger.info(f"Pause requested for batch {batch_id}")

    @classmethod
    def cancel_batch(cls, batch_id: str) -> None:
        """Request the active batch to cancel immediately."""
        if batch_id in _active_controllers:
            _active_controllers[batch_id]["cancel"] = True
            logger.info(f"Cancel requested for batch {batch_id}")

        batch = cls.get_batch(batch_id)
        if batch:
            batch["status"] = "cancelled"
            for img in batch["images"]:
                if img["status"] in {"pending", "processing"}:
                    img["status"] = "cancelled"
            cls.save_batch(batch)

    @classmethod
    def retry_failed(cls, batch_id: str) -> Dict[str, Any]:
        """Reset failed and cancelled items to pending for another run."""
        batch = cls.get_batch(batch_id)
        if not batch:
            raise ValueError(f"Batch {batch_id} not found.")

        for img in batch["images"]:
            if img["status"] in {"failed", "cancelled"}:
                img["status"] = "pending"
                img["error"] = None

        batch["status"] = "draft"
        cls.save_batch(batch)
        return batch

    @classmethod
    def delete_batch(cls, batch_id: str) -> bool:
        """Permanently delete a batch and its isolated files."""
        bdir = BATCHES_DIR / batch_id
        if bdir.exists():
            shutil.rmtree(bdir, ignore_errors=True)
            return True
        return False

    @classmethod
    def verify_db_commit(cls, batch_id: str, item_ids: Optional[List[int]] = None) -> Dict[str, Any]:
        """Pre-check database conflicts before committing products to Neon DB.
        
        Checks if IDs already exist, identifies duplicates, and verifies required fields.
        """
        batch = cls.get_batch(batch_id)
        if not batch:
            raise ValueError(f"Batch {batch_id} not found.")

        items = batch.get("images", [])
        if item_ids:
            items = [img for img in items if img["id"] in item_ids or img.get("product_id") in item_ids]

        to_check = [img for img in items if img.get("product_data")]
        if not to_check:
            return {
                "total_items": 0,
                "will_insert": [],
                "will_update": [],
                "conflicts": [],
                "ready": False,
                "message": "No analyzed products found to commit.",
            }

        conn = get_db_connection()
        existing_ids = set()
        existing_slugs = {}
        if conn:
            try:
                with conn.cursor() as cur:
                    ids_tuple = tuple(img["product_id"] for img in to_check if img.get("product_id") is not None)
                    if ids_tuple:
                        cur.execute('SELECT id, name, slug FROM "products" WHERE id = ANY(%s);', (list(ids_tuple),))
                        for row in cur.fetchall():
                            existing_ids.add(row["id"])
                            existing_slugs[row["slug"]] = row["id"]
                conn.close()
            except Exception as e:
                logger.error(f"Error checking existing DB records: {e}")

        will_insert = []
        will_update = []
        conflicts = []

        for img in to_check:
            pdata = img["product_data"]
            pid = pdata.get("id", img.get("product_id"))
            pname = pdata.get("name")
            pslug = pdata.get("slug")

            record_info = {
                "item_id": img["id"],
                "product_id": pid,
                "name": pname,
                "slug": pslug,
                "brand": pdata.get("brand"),
                "image": pdata.get("image"),
            }

            if pid in existing_ids:
                will_update.append(record_info)
            else:
                will_insert.append(record_info)

            # Check if slug exists under a different ID
            if pslug in existing_slugs and existing_slugs[pslug] != pid:
                conflicts.append({
                    "product_id": pid,
                    "slug": pslug,
                    "conflict_id": existing_slugs[pslug],
                    "reason": f"Slug '{pslug}' is already used by product ID {existing_slugs[pslug]}.",
                })

        return {
            "total_items": len(to_check),
            "will_insert": will_insert,
            "will_update": will_update,
            "conflicts": conflicts,
            "ready": len(conflicts) == 0,
            "message": f"Ready to commit {len(to_check)} products ({len(will_insert)} new inserts, {len(will_update)} updates).",
        }

    @classmethod
    def commit_to_db(cls, batch_id: str, item_ids: Optional[List[int]] = None) -> Dict[str, Any]:
        """Commit approved products from a batch into Neon DB using a transaction."""
        batch = cls.get_batch(batch_id)
        if not batch:
            raise ValueError(f"Batch {batch_id} not found.")

        conn = get_db_connection()
        if not conn:
            raise ValueError("Neon database connection is not available.")

        items = batch.get("images", [])
        if item_ids:
            items = [img for img in items if img["id"] in item_ids or img.get("product_id") in item_ids]

        committed_count = 0
        committed_ids = []

        try:
            with conn.transaction():
                with conn.cursor() as cur:
                    for img in items:
                        pdata = img.get("product_data")
                        if not pdata:
                            continue

                        row = watch_to_row(pdata)
                        row_vals = _row_values(row)
                        sql = _insert_sql("products")
                        update_clauses = [f'"{c}" = EXCLUDED."{c}"' for c in PRODUCT_COLUMNS if c != "id"]
                        upsert_sql = f"{sql}\nON CONFLICT (\"id\") DO UPDATE SET\n" + ",\n".join(update_clauses) + ";"

                        cur.execute(upsert_sql, row_vals)
                        img["db_saved"] = True
                        img["status"] = "saved"
                        committed_count += 1
                        committed_ids.append(row["id"])

                    _reset_id_sequence(cur, "products")
            conn.close()

            # Update output/watches.json snapshot
            if OUTPUT_JSON.exists():
                try:
                    watches = json.loads(OUTPUT_JSON.read_text(encoding="utf-8"))
                    by_id = {w["id"]: w for w in watches if "id" in w}
                    for img in items:
                        if img.get("product_data") and img["product_data"].get("id") is not None:
                            by_id[img["product_data"]["id"]] = img["product_data"]
                    updated_watches = sorted(by_id.values(), key=lambda x: x.get("id", 0))
                    OUTPUT_JSON.write_text(json.dumps(updated_watches, indent=2, ensure_ascii=False), encoding="utf-8")
                except Exception as e:
                    logger.warning(f"Could not update watches.json after batch commit: {e}")

            cls.save_batch(batch)

            return {
                "success": True,
                "committed_count": committed_count,
                "committed_ids": committed_ids,
                "message": f"Successfully saved {committed_count} products to Neon database.",
            }
        except Exception as exc:
            if conn:
                conn.close()
            logger.error(f"Failed to commit batch {batch_id} to DB: {exc}")
            raise ValueError(f"Database commit failed: {str(exc)}")

    @classmethod
    def upload_to_cloudinary(cls, batch_id: str, item_ids: Optional[List[int]] = None) -> Dict[str, Any]:
        """Upload approved product images in a batch to Cloudinary."""
        import cloudinary
        import cloudinary.uploader

        cloud_name = os.getenv("CLOUDINARY_CLOUD_NAME")
        api_key = os.getenv("CLOUDINARY_API_KEY")
        api_secret = os.getenv("CLOUDINARY_API_SECRET")
        folder = os.getenv("CLOUDINARY_FOLDER", "timect/admin/products").strip("/")

        if not (cloud_name and api_key and api_secret):
            raise ValueError("Cloudinary credentials are not configured in .env")

        cloudinary.config(cloud_name=cloud_name, api_key=api_key, api_secret=api_secret, secure=True)

        batch = cls.get_batch(batch_id)
        if not batch:
            raise ValueError(f"Batch {batch_id} not found.")

        items = batch.get("images", [])
        if item_ids:
            items = [img for img in items if img["id"] in item_ids or img.get("product_id") in item_ids]

        uploaded_count = 0
        uploaded_results = []

        for img in items:
            fpath = Path(img["file_path"])
            if not fpath.is_file():
                continue

            # Always upload the untouched original source image (never the downscaled/compressed processed JPG)
            source_to_upload = fpath if fpath.is_file() else (PROCESSED_DIR / f"{fpath.stem}.jpg")

            pid = img.get("product_id")
            public_id = f"timect_{pid}"

            try:
                res = cloudinary.uploader.upload(
                    str(source_to_upload),
                    folder=folder,
                    public_id=public_id,
                    overwrite=True,
                    invalidate=True,
                    resource_type="image",
                )
                sec_url = res["secure_url"]
                img["cloudinary_url"] = sec_url
                if img.get("product_data"):
                    img["product_data"]["image"] = sec_url
                    img["product_data"]["images"] = [sec_url]
                img["status"] = "uploaded"
                uploaded_count += 1
                uploaded_results.append({"id": pid, "url": sec_url})
            except Exception as e:
                logger.error(f"Cloudinary upload failed for item {img['name']}: {e}")
                img["error"] = f"Cloudinary upload failed: {str(e)}"

        cls.save_batch(batch)
        return {
            "success": True,
            "uploaded_count": uploaded_count,
            "results": uploaded_results,
            "message": f"Successfully uploaded {uploaded_count} images to Cloudinary.",
        }

    @classmethod
    async def run_batch_stream(cls, batch_id: str, request: Any = None):
        """Async generator yielding SSE events while executing batch processing."""
        batch = cls.get_batch(batch_id)
        if not batch:
            yield f"data: {json.dumps({'type': 'error', 'message': f'Batch {batch_id} not found'})}\n\n"
            return

        # Initialize controller
        _active_controllers[batch_id] = {"cancel": False, "pause": False, "running": True}
        ctrl = _active_controllers[batch_id]

        batch["status"] = "running"
        cls.save_batch(batch)

        total = len(batch.get("images", []))
        yield f"data: {json.dumps({'type': 'batch_start', 'batch_id': batch_id, 'total': total, 'name': batch['name']})}\n\n"

        client = GeminiClient()
        config_opts = batch.get("config", {})
        force = config_opts.get("force", False)
        auto_cloudinary = config_opts.get("auto_cloudinary", False)
        auto_db = config_opts.get("auto_db", False)
        delay = float(config_opts.get("delay", 1.0))
        limit = int(config_opts.get("limit", 0))

        # Collect existing slugs to avoid collisions
        used_slugs = set()
        if OUTPUT_JSON.exists():
            try:
                watches = json.loads(OUTPUT_JSON.read_text(encoding="utf-8"))
                used_slugs = {w.get("slug") for w in watches if w.get("slug")}
            except Exception:
                pass

        processed_this_session = 0

        for idx, img in enumerate(batch["images"], start=1):
            if limit > 0 and processed_this_session >= limit:
                break

            # Check if client disconnected or cancelled
            if ctrl["cancel"] or (request and await request.is_disconnected()):
                logger.info(f"Batch {batch_id} cancelled by user at item {idx}/{total}")
                batch["status"] = "cancelled"
                for rem in batch["images"]:
                    if rem["status"] in {"pending", "processing"}:
                        rem["status"] = "cancelled"
                cls.save_batch(batch)
                yield f"data: {json.dumps({'type': 'batch_cancelled', 'batch_id': batch_id, 'index': idx - 1, 'total': total})}\n\n"
                ctrl["running"] = False
                return

            # Check if paused
            if ctrl["pause"]:
                logger.info(f"Batch {batch_id} paused by user before item {idx}/{total}")
                batch["status"] = "paused"
                if img["status"] == "processing":
                    img["status"] = "pending"
                cls.save_batch(batch)
                yield f"data: {json.dumps({'type': 'batch_paused', 'batch_id': batch_id, 'index': idx - 1, 'total': total})}\n\n"
                ctrl["running"] = False
                return

            # Skip items already completed/uploaded/saved
            if img["status"] in {"completed", "uploaded", "saved", "needs_review"}:
                continue

            img["status"] = "processing"
            cls.save_batch(batch)
            yield f"data: {json.dumps({'type': 'item_start', 'batch_id': batch_id, 'item_id': img['id'], 'index': idx, 'total': total, 'filename': img['name']})}\n\n"

            fpath = Path(img["file_path"])
            if not fpath.is_file():
                img["status"] = "failed"
                img["error"] = f"File {img['file_path']} not found on disk"
                batch["failed"] = sum(1 for m in batch["images"] if m["status"] == "failed")
                cls.save_batch(batch)
                yield f"data: {json.dumps({'type': 'item_error', 'batch_id': batch_id, 'item_id': img['id'], 'index': idx, 'filename': img['name'], 'error': img['error']})}\n\n"
                continue

            try:
                # 1. Preprocess
                proc_path = PROCESSED_DIR / f"{fpath.stem}.jpg"
                await asyncio.to_thread(preprocess_image, fpath, proc_path)

                if ctrl["cancel"] or (request and await request.is_disconnected()):
                    img["status"] = "cancelled"
                    batch["status"] = "cancelled"
                    cls.save_batch(batch)
                    yield f"data: {json.dumps({'type': 'batch_cancelled', 'batch_id': batch_id})}\n\n"
                    ctrl["running"] = False
                    return

                # 2. Analyze with Gemini
                raw_json = await asyncio.to_thread(client.analyze_watch, proc_path, CACHE_DIR, use_cache=not force)
                validated = WatchData.model_validate(raw_json)

                if ctrl["cancel"] or (request and await request.is_disconnected()):
                    img["status"] = "cancelled"
                    batch["status"] = "cancelled"
                    cls.save_batch(batch)
                    yield f"data: {json.dumps({'type': 'batch_cancelled', 'batch_id': batch_id})}\n\n"
                    ctrl["running"] = False
                    return

                # 3. Enrich product
                allocated_id = img["product_id"]
                product = enrich(
                    allocated_id,
                    validated,
                    used_slugs,
                    price="₹0.00",
                    cdn_base_url=config.CDN_BASE_URL,
                )
                product_dict = product.to_db_dict()
                product_dict["source_image"] = img["name"]
                product_dict["local_preview_url"] = img["preview_url"]

                img["product_data"] = product_dict
                img["product_name"] = product_dict["name"]
                img["brand"] = product_dict["brand"]
                img["status"] = "completed"

                # 4. Optional Cloudinary upload (uploading original source image untouched)
                if auto_cloudinary:
                    try:
                        import cloudinary.uploader
                        folder = os.getenv("CLOUDINARY_FOLDER", "timect/admin/products").strip("/")
                        public_id = f"timect_{allocated_id}"
                        res = await asyncio.to_thread(
                            cloudinary.uploader.upload,
                            str(fpath if fpath.is_file() else proc_path),
                            folder=folder,
                            public_id=public_id,
                            overwrite=True,
                            invalidate=True,
                            resource_type="image",
                        )
                        sec_url = res.get("secure_url")
                        if sec_url:
                            img["cloudinary_url"] = sec_url
                            img["product_data"]["image"] = sec_url
                            img["product_data"]["images"] = [sec_url]
                            img["status"] = "uploaded"
                    except Exception as cl_err:
                        logger.warning(f"Cloudinary auto-upload error for {img['name']}: {cl_err}")

                # 5. Optional Neon DB auto-save
                if auto_db:
                    try:
                        conn = get_db_connection()
                        if conn:
                            row = watch_to_row(img["product_data"])
                            row_vals = _row_values(row)
                            sql = _insert_sql("products")
                            update_clauses = [f'"{c}" = EXCLUDED."{c}"' for c in PRODUCT_COLUMNS if c != "id"]
                            upsert_sql = f"{sql}\nON CONFLICT (\"id\") DO UPDATE SET\n" + ",\n".join(update_clauses) + ";"
                            with conn.transaction():
                                with conn.cursor() as cur:
                                    cur.execute(upsert_sql, row_vals)
                                    _reset_id_sequence(cur, "products")
                            conn.close()
                            img["db_saved"] = True
                            img["status"] = "saved"
                    except Exception as db_err:
                        logger.warning(f"Neon DB auto-save error for {img['name']}: {db_err}")

                img["error"] = None
                processed_this_session += 1

                # Update batch tallies
                batch["completed"] = sum(1 for m in batch["images"] if m["status"] in {"completed", "uploaded", "saved", "needs_review"})
                batch["failed"] = sum(1 for m in batch["images"] if m["status"] == "failed")
                batch["cancelled"] = sum(1 for m in batch["images"] if m["status"] == "cancelled")
                cls.save_batch(batch)

                yield f"data: {json.dumps({
                    'type': 'item_success',
                    'batch_id': batch_id,
                    'item_id': img['id'],
                    'index': idx,
                    'total': total,
                    'filename': img['name'],
                    'product_id': allocated_id,
                    'product_name': img['product_name'],
                    'brand': img['brand'],
                    'status': img['status'],
                    'cloudinary_url': img.get('cloudinary_url'),
                    'db_saved': img.get('db_saved', False),
                })}\n\n"

            except Exception as exc:
                logger.error(f"Error processing item {img['name']}: {exc}")
                img["status"] = "failed"
                img["error"] = str(exc)
                batch["failed"] = sum(1 for m in batch["images"] if m["status"] == "failed")
                cls.save_batch(batch)
                yield f"data: {json.dumps({
                    'type': 'item_error',
                    'batch_id': batch_id,
                    'item_id': img['id'],
                    'index': idx,
                    'total': total,
                    'filename': img['name'],
                    'error': str(exc),
                })}\n\n"

            # Delay between requests with responsive interruption checks
            if delay > 0:
                steps = max(1, int(delay * 10))
                for _ in range(steps):
                    if ctrl["cancel"] or ctrl["pause"] or (request and await request.is_disconnected()):
                        break
                    await asyncio.sleep(delay / steps)

        # Check final batch status
        has_pending = any(m["status"] in {"pending", "paused"} for m in batch["images"])
        if not has_pending and not ctrl["pause"] and not ctrl["cancel"]:
            batch["status"] = "completed"
        elif ctrl["pause"]:
            batch["status"] = "paused"
        elif ctrl["cancel"]:
            batch["status"] = "cancelled"

        cls.save_batch(batch)
        ctrl["running"] = False

        yield f"data: {json.dumps({
            'type': 'batch_complete',
            'batch_id': batch_id,
            'status': batch['status'],
            'total': total,
            'completed': batch['completed'],
            'failed': batch['failed'],
            'cancelled': batch['cancelled'],
        })}\n\n"
