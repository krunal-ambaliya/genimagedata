"""Map already-uploaded Cloudinary URLs onto Neon products.image / images (no upload)."""

from __future__ import annotations

import argparse
import json
import logging
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

from config import (
    CLOUDINARY_SNAPSHOT_JSON,
    IMAGE_MAP_SNAPSHOT_JSON,
    IMAGE_MAP_SQL,
    PRODUCTS_TABLE,
    ensure_directories,
)
from feed_products import _connect, _qualified_table, _require_database_url, snapshot_to_jsonable

logger = logging.getLogger(__name__)


def load_cloudinary_urls(snapshot_path: Path = CLOUDINARY_SNAPSHOT_JSON) -> list[dict[str, Any]]:
    if not snapshot_path.exists():
        raise FileNotFoundError(
            f"No Cloudinary snapshot at {snapshot_path}. "
            "Use the already-uploaded mapping file; do not re-upload."
        )
    payload = json.loads(snapshot_path.read_text(encoding="utf-8"))
    items = payload.get("items", payload) if isinstance(payload, dict) else payload
    mapping: list[dict[str, Any]] = []
    for item in items or []:
        if item.get("id") is None or not item.get("secure_url"):
            continue
        mapping.append(
            {
                "id": int(item["id"]),
                "public_id": item.get("public_id"),
                "secure_url": str(item["secure_url"]),
            }
        )
    if not mapping:
        raise ValueError(f"{snapshot_path} has no id/secure_url pairs")
    return mapping


def build_update_sql(table: str, watch_id: int, url: str) -> str:
    images = json.dumps([url], ensure_ascii=False).replace("'", "''")
    url_sql = url.replace("'", "''")
    return (
        f'UPDATE {_qualified_table(table)} '
        f"SET \"image\" = '{url_sql}', \"images\" = '{images}'::jsonb "
        f'WHERE "id" = {int(watch_id)};'
    )


def write_sql_file(mapping: list[dict[str, Any]], dest: Path, table: str = PRODUCTS_TABLE) -> Path:
    dest.parent.mkdir(parents=True, exist_ok=True)
    lines = [
        "-- Map already-uploaded Cloudinary images onto products (no upload).",
        f"-- Generated {datetime.now(timezone.utc).isoformat()}",
        "BEGIN;",
        "",
    ]
    for item in mapping:
        lines.append(build_update_sql(table, item["id"], item["secure_url"]))
    lines.extend(["", "COMMIT;", ""])
    dest.write_text("\n".join(lines), encoding="utf-8")
    return dest


def write_map_snapshot(
    previous_rows: list[dict[str, Any]],
    mapped_ids: list[int],
    dest: Path = IMAGE_MAP_SNAPSHOT_JSON,
) -> Path:
    dest.parent.mkdir(parents=True, exist_ok=True)
    payload = {
        "mapped_at": datetime.now(timezone.utc).isoformat(),
        "mapped_ids": mapped_ids,
        "previous_rows": [snapshot_to_jsonable(row) for row in previous_rows],
    }
    dest.write_text(json.dumps(payload, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return dest


def map_images(
    snapshot_path: Path = CLOUDINARY_SNAPSHOT_JSON,
    *,
    database_url: str | None = None,
    table: str = PRODUCTS_TABLE,
    force: bool = False,
) -> int:
    ensure_directories()
    if IMAGE_MAP_SNAPSHOT_JSON.exists() and not force:
        logger.error(
            "Image-map snapshot already exists at %s. Revert first with --revert-db-images, "
            "or pass --force to replace it.",
            IMAGE_MAP_SNAPSHOT_JSON,
        )
        return 1

    mapping = load_cloudinary_urls(snapshot_path)
    ids = [item["id"] for item in mapping]
    url = _require_database_url(database_url)
    write_sql_file(mapping, IMAGE_MAP_SQL, table)

    from psycopg.types.json import Jsonb

    with _connect(url) as conn:
        with conn.transaction():
            with conn.cursor() as cur:
                cur.execute(
                    f"""
                    SELECT id, image, images, hover_image
                    FROM {_qualified_table(table)}
                    WHERE id = ANY(%s)
                    ORDER BY id
                    """,
                    (ids,),
                )
                previous = list(cur.fetchall())
                if not previous:
                    logger.error("No matching product ids in %s for %s", table, ids[:5])
                    return 1
                write_map_snapshot(previous, ids)
                for item in mapping:
                    cur.execute(
                        f"""
                        UPDATE {_qualified_table(table)}
                        SET image = %s, images = %s
                        WHERE id = %s
                        """,
                        (item["secure_url"], Jsonb([item["secure_url"]]), item["id"]),
                    )

    logger.info(
        "Mapped %s Cloudinary URL(s) onto %s (updated %s existing row(s)). SQL: %s",
        len(mapping),
        table,
        len(previous),
        IMAGE_MAP_SQL,
    )
    return 0


def revert(
    snapshot_path: Path = IMAGE_MAP_SNAPSHOT_JSON,
    *,
    database_url: str | None = None,
    table: str = PRODUCTS_TABLE,
) -> int:
    ensure_directories()
    if not snapshot_path.exists():
        logger.error("No image-map snapshot at %s — nothing to revert.", snapshot_path)
        return 1

    payload = json.loads(snapshot_path.read_text(encoding="utf-8"))
    previous_rows = list(payload.get("previous_rows") or [])
    url = _require_database_url(database_url)

    from psycopg.types.json import Jsonb

    with _connect(url) as conn:
        with conn.transaction():
            with conn.cursor() as cur:
                for row in previous_rows:
                    images = row.get("images")
                    cur.execute(
                        f"""
                        UPDATE {_qualified_table(table)}
                        SET image = %s, images = %s, hover_image = %s
                        WHERE id = %s
                        """,
                        (
                            row.get("image"),
                            None if images is None else Jsonb(images),
                            row.get("hover_image"),
                            int(row["id"]),
                        ),
                    )

    snapshot_path.unlink()
    logger.info(
        "Reverted image URLs on %s product(s). Removed %s",
        len(previous_rows),
        snapshot_path,
    )
    return 0


def parse_args(argv: Optional[list[str]] = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Map already-uploaded Cloudinary URLs onto Neon products (no upload)."
    )
    parser.add_argument(
        "--map",
        action="store_true",
        help="UPDATE products.image / images from the Cloudinary snapshot (default)",
    )
    parser.add_argument(
        "--revert",
        action="store_true",
        help="Restore previous image / images columns",
    )
    parser.add_argument(
        "--force",
        action="store_true",
        help="Replace an existing image-map snapshot",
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
    return map_images(force=args.force)


if __name__ == "__main__":
    raise SystemExit(main())
