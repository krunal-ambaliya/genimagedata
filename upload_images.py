"""Upload catalog source images to Cloudinary as {prefix}_{id}, with snapshot revert."""

from __future__ import annotations

import argparse
import json
import logging
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable, Optional

from config import (
    CLOUDINARY_API_KEY,
    CLOUDINARY_API_SECRET,
    CLOUDINARY_CLOUD_NAME,
    CLOUDINARY_FOLDER,
    CLOUDINARY_PREFIX,
    CLOUDINARY_SNAPSHOT_JSON,
    CLOUDINARY_URL,
    IMAGES_DIR,
    IMAGES_JSON,
    MANIFEST_JSON,
    OUTPUT_JSON,
    PROCESSED_DIR,
    ensure_directories,
)

logger = logging.getLogger(__name__)

Uploader = Callable[[Path, str, str], dict[str, Any]]
Destroyer = Callable[[str], dict[str, Any]]


def asset_name(watch_id: int, prefix: str = CLOUDINARY_PREFIX) -> str:
    return f"{prefix}_{int(watch_id)}"


def make_public_id(
    watch_id: int,
    prefix: str = CLOUDINARY_PREFIX,
    folder: str = CLOUDINARY_FOLDER,
) -> str:
    name = asset_name(watch_id, prefix)
    cleaned = (folder or "").strip().strip("/")
    return f"{cleaned}/{name}" if cleaned else name


def resolve_source_path(
    image_name: str,
    images_dir: Path = IMAGES_DIR,
    processed_dir: Path = PROCESSED_DIR,
) -> Optional[Path]:
    if not image_name:
        return None
    original = images_dir / image_name
    if original.is_file():
        return original
    processed = processed_dir / f"{Path(image_name).stem}.jpg"
    if processed.is_file():
        return processed
    return None


def load_json_list(path: Path) -> list[dict[str, Any]]:
    payload = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(payload, list):
        raise ValueError(f"{path} must contain a JSON array")
    return payload


def write_json(path: Path, payload: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def sources_by_id(
    images_path: Path = IMAGES_JSON,
    manifest_path: Path = MANIFEST_JSON,
) -> dict[int, str]:
    mapping: dict[int, str] = {}
    if manifest_path.exists():
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        items = manifest.get("items", manifest) if isinstance(manifest, dict) else manifest
        for item in items or []:
            if item.get("id") is None or not item.get("source"):
                continue
            mapping[int(item["id"])] = str(item["source"])
    if images_path.exists():
        for item in load_json_list(images_path):
            if item.get("id") is None or not item.get("image_name"):
                continue
            mapping[int(item["id"])] = str(item["image_name"])
    return mapping


def apply_secure_url(watch: dict[str, Any], url: str) -> dict[str, Any]:
    previous = {
        "image": watch.get("image"),
        "images": list(watch.get("images") or []),
        "hover_image": watch.get("hover_image"),
    }
    watch["image"] = url
    watch["images"] = [url]
    return previous


def restore_watch_urls(watch: dict[str, Any], previous: dict[str, Any]) -> None:
    watch["image"] = previous.get("previous_image", previous.get("image"))
    watch["images"] = list(
        previous.get("previous_images") or previous.get("images") or []
    )
    if "previous_hover_image" in previous:
        watch["hover_image"] = previous.get("previous_hover_image")
    elif "hover_image" in previous:
        watch["hover_image"] = previous.get("hover_image")


def update_image_map_url(entries: list[dict[str, Any]], watch_id: int, url: str) -> Optional[str]:
    previous = None
    for item in entries:
        if item.get("id") == watch_id:
            previous = item.get("image_url")
            item["image_url"] = url
            break
    return previous


def load_snapshot(path: Path = CLOUDINARY_SNAPSHOT_JSON) -> dict[str, Any]:
    payload = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(payload, dict) or "items" not in payload:
        raise ValueError(f"{path} is not a valid Cloudinary upload snapshot")
    return payload


def write_snapshot(payload: dict[str, Any], dest: Path = CLOUDINARY_SNAPSHOT_JSON) -> Path:
    write_json(dest, payload)
    return dest


def configure_cloudinary(
    cloudinary_url: str = CLOUDINARY_URL,
    cloud_name: str = CLOUDINARY_CLOUD_NAME,
    api_key: str = CLOUDINARY_API_KEY,
    api_secret: str = CLOUDINARY_API_SECRET,
) -> None:
    import cloudinary

    if cloudinary_url:
        cloudinary.config(cloudinary_url=cloudinary_url, secure=True)
        return
    if cloud_name and api_key and api_secret:
        cloudinary.config(
            cloud_name=cloud_name,
            api_key=api_key,
            api_secret=api_secret,
            secure=True,
        )
        return
    raise SystemExit(
        "Cloudinary credentials are not set. Add CLOUDINARY_URL or "
        "CLOUDINARY_CLOUD_NAME / CLOUDINARY_API_KEY / CLOUDINARY_API_SECRET to .env."
    )


def _default_uploader(path: Path, public_id: str, folder: str) -> dict[str, Any]:
    import cloudinary.uploader

    options: dict[str, Any] = {
        "public_id": asset_name_from_public_id(public_id, folder),
        "overwrite": True,
        "invalidate": True,
        "resource_type": "image",
        "unique_filename": False,
        "use_filename": False,
    }
    cleaned = (folder or "").strip().strip("/")
    if cleaned:
        options["folder"] = cleaned
    return cloudinary.uploader.upload(str(path), **options)


def _default_destroyer(public_id: str) -> dict[str, Any]:
    import cloudinary.uploader

    return cloudinary.uploader.destroy(public_id, invalidate=True, resource_type="image")


def asset_name_from_public_id(public_id: str, folder: str) -> str:
    cleaned = (folder or "").strip().strip("/")
    if cleaned and public_id.startswith(f"{cleaned}/"):
        return public_id[len(cleaned) + 1 :]
    return public_id.rsplit("/", 1)[-1]


def upload(
    watches_path: Path = OUTPUT_JSON,
    snapshot_path: Path = CLOUDINARY_SNAPSHOT_JSON,
    *,
    images_dir: Path = IMAGES_DIR,
    processed_dir: Path = PROCESSED_DIR,
    images_json: Path = IMAGES_JSON,
    prefix: str = CLOUDINARY_PREFIX,
    folder: str = CLOUDINARY_FOLDER,
    force: bool = False,
    limit: int = 0,
    uploader: Uploader | None = None,
    configure: bool = True,
) -> int:
    ensure_directories()
    if not watches_path.exists():
        logger.error("No catalog at %s — run the pipeline first.", watches_path)
        return 1
    if snapshot_path.exists() and not force:
        logger.error(
            "Snapshot already exists at %s. Revert first with --revert-images, "
            "or pass --force to replace the snapshot.",
            snapshot_path,
        )
        return 1

    watches = load_json_list(watches_path)
    batch = watches[:limit] if limit and limit > 0 else watches
    if not batch:
        logger.error("No watches to upload from %s", watches_path)
        return 1

    names = sources_by_id(images_json)
    image_map = load_json_list(images_json) if images_json.exists() else []
    previous_snapshot = load_snapshot(snapshot_path) if snapshot_path.exists() else {}
    previous_by_id = {
        int(item["id"]): item
        for item in previous_snapshot.get("items") or []
        if item.get("id") is not None
    }

    if configure:
        configure_cloudinary()
    send = uploader or _default_uploader

    items: list[dict[str, Any]] = []
    failed = 0

    for watch in batch:
        watch_id = watch.get("id")
        if watch_id is None:
            failed += 1
            logger.error("Skipping watch with no id")
            continue
        watch_id = int(watch_id)
        image_name = names.get(watch_id, "")
        source = resolve_source_path(image_name, images_dir, processed_dir)
        if source is None:
            failed += 1
            logger.error("No local image for id=%s name=%s", watch_id, image_name or "(missing)")
            continue

        public_id = make_public_id(watch_id, prefix, folder)
        try:
            result = send(source, public_id, folder)
        except Exception as exc:
            failed += 1
            logger.error("Upload failed for id=%s (%s): %s", watch_id, source.name, exc)
            continue

        url = str(result.get("secure_url") or result.get("url") or "")
        stored_id = str(result.get("public_id") or public_id)
        if not url:
            failed += 1
            logger.error("Upload returned no URL for id=%s", watch_id)
            continue

        previous = apply_secure_url(watch, url)
        prior = previous_by_id.get(watch_id, {})
        previous_map_url = update_image_map_url(image_map, watch_id, url)
        items.append(
            {
                "id": watch_id,
                "public_id": stored_id,
                "secure_url": url,
                "source": image_name,
                "previous_image": prior.get("previous_image", previous["image"]),
                "previous_images": prior.get("previous_images", previous["images"]),
                "previous_hover_image": prior.get(
                    "previous_hover_image", previous["hover_image"]
                ),
                "previous_map_url": prior.get("previous_map_url", previous_map_url),
            }
        )
        logger.info("[%s] %s -> %s", watch_id, source.name, stored_id)

    if not items:
        logger.error("No images uploaded.")
        return 1

    write_json(watches_path, watches)
    if image_map:
        write_json(images_json, image_map)
    write_snapshot(
        {
            "uploaded_at": datetime.now(timezone.utc).isoformat(),
            "prefix": prefix,
            "folder": folder,
            "items": items,
        },
        snapshot_path,
    )
    logger.info(
        "Uploaded %s image(s) to Cloudinary (failed=%s). Snapshot: %s",
        len(items),
        failed,
        snapshot_path,
    )
    return 0 if failed == 0 else 1


def revert(
    snapshot_path: Path = CLOUDINARY_SNAPSHOT_JSON,
    watches_path: Path = OUTPUT_JSON,
    images_json: Path = IMAGES_JSON,
    *,
    destroyer: Destroyer | None = None,
    configure: bool = True,
) -> int:
    ensure_directories()
    if not snapshot_path.exists():
        logger.error("No snapshot at %s — nothing to revert.", snapshot_path)
        return 1

    snapshot = load_snapshot(snapshot_path)
    items = list(snapshot.get("items") or [])
    if configure:
        configure_cloudinary()
    destroy = destroyer or _default_destroyer

    deleted = 0
    failed = 0
    for item in items:
        public_id = item.get("public_id")
        if not public_id:
            continue
        try:
            result = destroy(str(public_id))
            result_ok = str(result.get("result", "")).lower() in {"ok", "not found"}
            if not result_ok:
                failed += 1
                logger.error("Delete failed for %s: %s", public_id, result)
                continue
            deleted += 1
            logger.info("Deleted %s", public_id)
        except Exception as exc:
            failed += 1
            logger.error("Delete failed for %s: %s", public_id, exc)

    if watches_path.exists():
        watches = load_json_list(watches_path)
        by_id = {int(item["id"]): item for item in items if item.get("id") is not None}
        for watch in watches:
            if watch.get("id") is None:
                continue
            previous = by_id.get(int(watch["id"]))
            if previous:
                restore_watch_urls(watch, previous)
        write_json(watches_path, watches)

    if images_json.exists():
        image_map = load_json_list(images_json)
        previous_urls = {
            int(item["id"]): item.get("previous_map_url") or item.get("previous_image")
            for item in items
            if item.get("id") is not None
        }
        for entry in image_map:
            if entry.get("id") is None:
                continue
            watch_id = int(entry["id"])
            if watch_id in previous_urls and previous_urls[watch_id]:
                entry["image_url"] = previous_urls[watch_id]
        write_json(images_json, image_map)

    snapshot_path.unlink()
    logger.info(
        "Reverted Cloudinary upload (deleted=%s failed=%s). Removed %s",
        deleted,
        failed,
        snapshot_path,
    )
    return 0 if failed == 0 else 1


def parse_args(argv: Optional[list[str]] = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Upload watch images to Cloudinary as {prefix}_{id}, or delete that upload."
    )
    parser.add_argument(
        "--upload",
        action="store_true",
        help="Upload images and patch watches.json URLs (default if no flag)",
    )
    parser.add_argument(
        "--revert",
        action="store_true",
        help="Delete uploaded Cloudinary assets and restore previous URLs",
    )
    parser.add_argument(
        "--json",
        type=Path,
        default=OUTPUT_JSON,
        help="Catalog JSON to update (default: output/watches.json)",
    )
    parser.add_argument(
        "--limit",
        type=int,
        default=0,
        help="Upload only the first N watches",
    )
    parser.add_argument(
        "--force",
        action="store_true",
        help="Replace an existing snapshot instead of refusing to upload again",
    )
    parser.add_argument("-v", "--verbose", action="store_true")
    return parser.parse_args(argv)


def main(argv: Optional[list[str]] = None) -> int:
    args = parse_args(argv)
    logging.basicConfig(
        level=logging.DEBUG if args.verbose else logging.INFO,
        format="%(asctime)s %(levelname)s %(name)s: %(message)s",
    )
    if args.revert:
        return revert()
    return upload(args.json, force=args.force, limit=args.limit)


if __name__ == "__main__":
    raise SystemExit(main())
