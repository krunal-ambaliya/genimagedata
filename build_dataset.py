"""Orchestrate: preprocess -> Gemini -> Pydantic validate -> enrich -> watches.json + watch_images.json."""

from __future__ import annotations

import argparse
import json
import logging
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

from pydantic import ValidationError

from config import (
    CACHE_DIR,
    CDN_BASE_URL,
    DEFAULT_PRICE,
    ERRORS_LOG,
    GEMINI_MODEL,
    IMAGES_DIR,
    IMAGES_JSON,
    MANIFEST_JSON,
    OUTPUT_JSON,
    PROCESSED_DIR,
    REQUEST_DELAY,
    ensure_directories,
)
from gemini_client import GeminiClient, GeminiError, load_cached
from models import WatchData, WatchProduct
from postprocess import enrich
from preprocess import list_source_images, preprocess_all, processed_path_for

logger = logging.getLogger(__name__)


def configure_logging(verbose: bool = False) -> None:
    ensure_directories()
    level = logging.DEBUG if verbose else logging.INFO
    logging.basicConfig(
        level=level,
        format="%(asctime)s %(levelname)s %(name)s: %(message)s",
        handlers=[
            logging.StreamHandler(sys.stdout),
            logging.FileHandler(Path("logs") / "pipeline.log", encoding="utf-8"),
        ],
    )


def log_error(image_path: Path, error: Exception) -> None:
    record = {
        "image": image_path.name,
        "error": str(error),
        "type": error.__class__.__name__,
        "at": datetime.now(timezone.utc).isoformat(),
    }
    with ERRORS_LOG.open("a", encoding="utf-8") as handle:
        handle.write(json.dumps(record, ensure_ascii=False) + "\n")
    logger.error("Skipping %s: %s", image_path.name, error)


def write_output(products: list[WatchProduct], dest: Path = OUTPUT_JSON) -> Path:
    dest.parent.mkdir(parents=True, exist_ok=True)
    payload = [item.to_db_dict() for item in products]
    dest.write_text(json.dumps(payload, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return dest


def build_image_map(
    products: list[WatchProduct],
    sources_by_id: dict[int, str],
) -> list[dict[str, Any]]:
    """Slim id → original filename + catalog image URL mapping."""
    return [
        {
            "id": product.id,
            "image_name": sources_by_id.get(product.id, ""),
            "image_url": product.image,
        }
        for product in products
    ]


def write_image_map(
    products: list[WatchProduct],
    sources_by_id: dict[int, str],
    dest: Path = IMAGES_JSON,
) -> Path:
    dest.parent.mkdir(parents=True, exist_ok=True)
    payload = build_image_map(products, sources_by_id)
    dest.write_text(json.dumps(payload, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return dest


def image_map_from_existing(
    watches_path: Path = OUTPUT_JSON,
    manifest_path: Path = MANIFEST_JSON,
) -> list[dict[str, Any]]:
    """Join existing watches.json + manifest.json into the slim image map."""
    watches = json.loads(watches_path.read_text(encoding="utf-8"))
    if not isinstance(watches, list):
        raise ValueError(f"{watches_path} must contain a JSON array")

    sources_by_id: dict[int, str] = {}
    if manifest_path.exists():
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        items = manifest.get("items", manifest) if isinstance(manifest, dict) else manifest
        for item in items or []:
            watch_id = item.get("id")
            source = item.get("source")
            if watch_id is None or not source:
                continue
            sources_by_id[int(watch_id)] = str(source)

    mapping: list[dict[str, Any]] = []
    for watch in watches:
        watch_id = watch.get("id")
        if watch_id is None:
            continue
        mapping.append(
            {
                "id": int(watch_id),
                "image_name": sources_by_id.get(int(watch_id), ""),
                "image_url": str(watch.get("image") or ""),
            }
        )
    return mapping


def write_manifest(
    entries: list[dict[str, Any]],
    dest: Path = MANIFEST_JSON,
    model: str | None = None,
) -> Path:
    dest.parent.mkdir(parents=True, exist_ok=True)
    payload = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "model": model or GEMINI_MODEL,
        "count": len(entries),
        "items": entries,
    }
    dest.write_text(json.dumps(payload, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return dest


def parse_args(argv: Optional[list[str]] = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Convert watch images into structured catalog JSON via Gemini."
    )
    parser.add_argument(
        "--images",
        type=Path,
        default=IMAGES_DIR,
        help="Folder of source images (default: images/)",
    )
    parser.add_argument(
        "--output",
        type=Path,
        default=OUTPUT_JSON,
        help="Combined JSON output path (default: output/watches.json)",
    )
    parser.add_argument("--limit", type=int, default=0, help="Process only the first N images")
    parser.add_argument(
        "--force",
        action="store_true",
        help="Ignore cache and re-call Gemini for every image",
    )
    parser.add_argument(
        "--preprocess-only",
        action="store_true",
        help="Resize/compress images and exit",
    )
    parser.add_argument(
        "--resume",
        action="store_true",
        default=True,
        help="Use cached Gemini responses when present (default)",
    )
    parser.add_argument(
        "--no-resume",
        dest="resume",
        action="store_false",
        help="Do not read the per-image cache",
    )
    parser.add_argument(
        "--delay",
        type=float,
        default=REQUEST_DELAY,
        help="Extra seconds to sleep after each live Gemini call "
        "(calls are already capped at 12/min)",
    )
    parser.add_argument(
        "--export-sheets",
        action="store_true",
        help="Push flattened review rows to Google Sheets",
    )
    parser.add_argument(
        "--export-csv",
        type=Path,
        default=None,
        help="Also write a review CSV to this path",
    )
    parser.add_argument(
        "--map-images",
        action="store_true",
        help="Rebuild output/watch_images.json from existing watches.json + manifest.json and exit",
    )
    parser.add_argument(
        "--feed-db",
        action="store_true",
        help="Upsert output/watches.json into the Neon products table and snapshot overwritten rows",
    )
    parser.add_argument(
        "--revert-db",
        action="store_true",
        help="Undo the last --feed-db using output/products_feed_snapshot.json",
    )
    parser.add_argument(
        "--upload-images",
        action="store_true",
        help="Upload source images to Cloudinary as {prefix}_{id} and patch watches.json URLs",
    )
    parser.add_argument(
        "--revert-images",
        action="store_true",
        help="Delete the last Cloudinary upload and restore previous image URLs",
    )
    parser.add_argument(
        "--map-db-images",
        action="store_true",
        help="UPDATE Neon products.image / images from already-uploaded Cloudinary URLs (no upload)",
    )
    parser.add_argument(
        "--revert-db-images",
        action="store_true",
        help="Undo the last --map-db-images and restore previous product image URLs",
    )
    parser.add_argument("-v", "--verbose", action="store_true")
    return parser.parse_args(argv)


def run(args: argparse.Namespace) -> int:
    ensure_directories()

    if args.revert_db:
        from feed_products import revert

        return revert()

    if args.feed_db:
        from feed_products import feed

        return feed(args.output, force=args.force)

    if args.revert_images:
        from upload_images import revert as revert_images

        return revert_images()

    if args.upload_images:
        from upload_images import upload

        return upload(args.output, force=args.force, limit=args.limit)

    if args.revert_db_images:
        from map_db_images import revert as revert_db_images

        return revert_db_images()

    if args.map_db_images:
        from map_db_images import map_images

        return map_images(force=args.force)

    if args.map_images:
        return write_image_map_from_existing(args.output)

    sources = list_source_images(args.images)
    if args.limit and args.limit > 0:
        sources = sources[: args.limit]

    if not sources:
        logger.error("No images found in %s. Drop JPG/PNG files there and re-run.", args.images)
        return 1

    logger.info("Found %s source image(s)", len(sources))
    processed = preprocess_all(args.images, PROCESSED_DIR, sources=sources)
    processed_by_stem = {path.stem: path for path in processed}

    if args.preprocess_only:
        logger.info("Preprocess-only complete (%s files)", len(processed))
        return 0

    client = GeminiClient()
    products: list[WatchProduct] = []
    manifest: list[dict[str, Any]] = []
    used_slugs: set[str] = set()
    failed = 0
    cache_hits = 0
    live_calls = 0

    for index, source in enumerate(sources, start=0):
        processed_image = processed_by_stem.get(source.stem) or processed_path_for(source)
        if not processed_image.exists():
            log_error(source, FileNotFoundError(f"Missing processed image {processed_image}"))
            failed += 1
            manifest.append(
                {
                    "id": index,
                    "source": source.name,
                    "status": "missing_processed",
                }
            )
            continue

        use_cache = args.resume and not args.force
        was_cached = use_cache and load_cached(processed_image, CACHE_DIR) is not None

        try:
            raw = client.analyze_watch(processed_image, CACHE_DIR, use_cache=use_cache)
            if was_cached:
                cache_hits += 1
            else:
                live_calls += 1
            validated = WatchData.model_validate(raw)
            product = enrich(
                index,
                validated,
                used_slugs,
                price=DEFAULT_PRICE,
                cdn_base_url=CDN_BASE_URL,
            )
            products.append(product)
            manifest.append(
                {
                    "id": product.id,
                    "slug": product.slug,
                    "source": source.name,
                    "status": "cached" if was_cached else "ok",
                    "needs_review": product.needs_review,
                }
            )
            logger.info(
                "[%s/%s] %s -> %s (%s)",
                index,
                len(sources),
                source.name,
                product.slug,
                "cache" if was_cached else "live",
            )
        except (GeminiError, ValidationError, json.JSONDecodeError, OSError) as exc:
            failed += 1
            log_error(source, exc)
            manifest.append({"id": index, "source": source.name, "status": "error", "error": str(exc)})
            continue

        if not was_cached and index < len(sources) and args.delay > 0:
            time.sleep(args.delay)

    write_output(products, args.output)
    write_manifest(manifest, model=client.model_name)
    sources_by_id = {
        int(item["id"]): str(item["source"])
        for item in manifest
        if item.get("id") is not None and item.get("source")
    }
    write_image_map(products, sources_by_id)

    sources_by_slug = {
        item["slug"]: item["source"] for item in manifest if item.get("slug") and item.get("source")
    }

    if args.export_csv:
        from sheets_export import write_review_csv

        write_review_csv(products, args.export_csv, sources_by_slug)

    if args.export_sheets:
        from sheets_export import export_to_sheets

        url = export_to_sheets(products, sources_by_slug)
        logger.info("Google Sheets: %s", url)

    review_count = sum(1 for item in products if item.needs_review)
    logger.info(
        "Done. wrote=%s failed=%s cache_hits=%s live_calls=%s needs_review=%s output=%s",
        len(products),
        failed,
        cache_hits,
        live_calls,
        review_count,
        args.output,
    )
    return 0 if products else 1


def write_image_map_from_existing(watches_path: Path = OUTPUT_JSON) -> int:
    if not watches_path.exists():
        logger.error("No catalog at %s — run the pipeline first.", watches_path)
        return 1
    mapping = image_map_from_existing(watches_path, MANIFEST_JSON)
    IMAGES_JSON.parent.mkdir(parents=True, exist_ok=True)
    IMAGES_JSON.write_text(
        json.dumps(mapping, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )
    logger.info("Wrote %s image mapping(s) to %s", len(mapping), IMAGES_JSON)
    return 0 if mapping else 1


def main(argv: Optional[list[str]] = None) -> int:
    args = parse_args(argv)
    configure_logging(args.verbose)
    return run(args)


if __name__ == "__main__":
    raise SystemExit(main())
