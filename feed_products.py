"""Upsert output/watches.json into the Neon products table, with snapshot revert."""

from __future__ import annotations

import argparse
import json
import logging
from datetime import datetime, timezone
from decimal import Decimal, InvalidOperation
from pathlib import Path
from typing import Any, Optional

from config import (
    DATABASE_URL,
    OUTPUT_JSON,
    PRODUCTS_SNAPSHOT_JSON,
    PRODUCTS_TABLE,
    ensure_directories,
)

logger = logging.getLogger(__name__)

PRODUCT_COLUMNS = (
    "id",
    "slug",
    "is_main_product",
    "is_new_arrival",
    "is_recommended",
    "is_related",
    "name",
    "price",
    "image",
    "brand",
    "title",
    "subtitle",
    "price_subtext",
    "sizes",
    "images",
    "variants",
    "specifications",
    "tag",
    "code",
    "collection",
    "description",
    "gender",
    "rating",
    "hover_image",
    "status",
)

JSONB_COLUMNS = frozenset({"sizes", "images", "variants", "specifications"})


def parse_rating(value: Any) -> Optional[Decimal]:
    if value is None or value == "":
        return None
    try:
        return Decimal(str(value).strip())
    except (InvalidOperation, ValueError):
        return None


def watch_to_row(watch: dict[str, Any]) -> dict[str, Any]:
    """Map a watches.json object onto the products table columns."""
    if watch.get("id") is None:
        raise ValueError("watch is missing id")
    if not watch.get("slug"):
        raise ValueError(f"watch id={watch.get('id')} is missing slug")
    price = watch.get("price")
    if price is None or str(price).strip() == "":
        raise ValueError(f"watch id={watch['id']} is missing price")

    return {
        "id": int(watch["id"]),
        "slug": str(watch["slug"]),
        "is_main_product": bool(watch.get("is_main_product", False)),
        "is_new_arrival": bool(watch.get("is_new_arrival", False)),
        "is_recommended": bool(watch.get("is_recommended", False)),
        "is_related": bool(watch.get("is_related", False)),
        "name": watch.get("name"),
        "price": str(price),
        "image": watch.get("image"),
        "brand": watch.get("brand"),
        "title": watch.get("title"),
        "subtitle": watch.get("subtitle"),
        "price_subtext": watch.get("price_subtext"),
        "sizes": list(watch.get("sizes") or []),
        "images": list(watch.get("images") or []),
        "variants": list(watch.get("variants") or []),
        "specifications": list(watch.get("specifications") or []),
        "tag": watch.get("tag"),
        "code": watch.get("code"),
        "collection": watch.get("collection"),
        "description": watch.get("description"),
        "gender": watch.get("gender"),
        "rating": parse_rating(watch.get("rating")),
        "hover_image": watch.get("hover_image"),
        "status": str(watch.get("status") or "published"),
    }


def load_watches(path: Path) -> list[dict[str, Any]]:
    payload = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(payload, list):
        raise ValueError(f"{path} must contain a JSON array")
    return [watch_to_row(item) for item in payload]


def snapshot_to_jsonable(row: dict[str, Any]) -> dict[str, Any]:
    ready = dict(row)
    rating = ready.get("rating")
    if isinstance(rating, Decimal):
        ready["rating"] = str(rating)
    return ready


def load_snapshot(path: Path = PRODUCTS_SNAPSHOT_JSON) -> dict[str, Any]:
    payload = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(payload, dict) or "fed_ids" not in payload:
        raise ValueError(f"{path} is not a valid products feed snapshot")
    return payload


def write_snapshot(
    fed_ids: list[int],
    previous_rows: list[dict[str, Any]],
    dest: Path = PRODUCTS_SNAPSHOT_JSON,
) -> Path:
    dest.parent.mkdir(parents=True, exist_ok=True)
    payload = {
        "fed_at": datetime.now(timezone.utc).isoformat(),
        "fed_ids": fed_ids,
        "previous_rows": [snapshot_to_jsonable(row) for row in previous_rows],
    }
    dest.write_text(json.dumps(payload, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return dest


def _require_database_url(url: str | None = None) -> str:
    value = (url if url is not None else DATABASE_URL).strip()
    if not value:
        raise SystemExit(
            "DATABASE_URL is not set. Add the Neon connection string to .env "
            "(see .env.example) and retry."
        )
    return value


def _connect(database_url: str):
    import psycopg
    from psycopg.rows import dict_row

    return psycopg.connect(database_url, row_factory=dict_row, connect_timeout=30)


def _as_db_value(column: str, value: Any) -> Any:
    if column in JSONB_COLUMNS:
        from psycopg.types.json import Jsonb

        return None if value is None else Jsonb(value)
    if column == "rating" and value is not None and not isinstance(value, Decimal):
        return parse_rating(value)
    return value


def _row_values(row: dict[str, Any]) -> tuple[Any, ...]:
    return tuple(_as_db_value(column, row.get(column)) for column in PRODUCT_COLUMNS)


def _qualified_table(table: str) -> str:
    name = table.strip() or "products"
    if not name.replace("_", "").isalnum():
        raise ValueError(f"unsafe table name: {table}")
    return f'"{name}"'


def _insert_sql(table: str) -> str:
    columns = ", ".join(f'"{column}"' for column in PRODUCT_COLUMNS)
    placeholders = ", ".join("%s" for _ in PRODUCT_COLUMNS)
    return f"INSERT INTO {_qualified_table(table)} ({columns}) VALUES ({placeholders})"


def _reset_id_sequence(cur: Any, table: str) -> None:
    cur.execute(
        f"""
        SELECT setval(
            pg_get_serial_sequence('{table}', 'id'),
            GREATEST(COALESCE((SELECT MAX(id) FROM {_qualified_table(table)}), 1), 1)
        )
        """
    )


def fetch_conflicting_rows(
    cur: Any,
    table: str,
    ids: list[int],
    slugs: list[str],
) -> list[dict[str, Any]]:
    cur.execute(
        f"""
        SELECT * FROM {_qualified_table(table)}
        WHERE id = ANY(%s) OR slug = ANY(%s)
        ORDER BY id
        """,
        (ids, slugs),
    )
    return list(cur.fetchall())


def feed(
    watches_path: Path = OUTPUT_JSON,
    snapshot_path: Path = PRODUCTS_SNAPSHOT_JSON,
    *,
    database_url: str | None = None,
    table: str = PRODUCTS_TABLE,
    force: bool = False,
) -> int:
    ensure_directories()
    if not watches_path.exists():
        logger.error("No catalog at %s — run the pipeline first.", watches_path)
        return 1
    if snapshot_path.exists() and not force:
        logger.error(
            "Snapshot already exists at %s. Revert first with --revert-db, "
            "or pass --force to replace the snapshot.",
            snapshot_path,
        )
        return 1

    rows = load_watches(watches_path)
    if not rows:
        logger.error("No watches to feed from %s", watches_path)
        return 1

    ids = [row["id"] for row in rows]
    slugs = [row["slug"] for row in rows]
    url = _require_database_url(database_url)

    with _connect(url) as conn:
        with conn.transaction():
            with conn.cursor() as cur:
                previous = fetch_conflicting_rows(cur, table, ids, slugs)
                write_snapshot(ids, previous, snapshot_path)
                cur.execute(
                    f"""
                    DELETE FROM {_qualified_table(table)}
                    WHERE id = ANY(%s) OR slug = ANY(%s)
                    """,
                    (ids, slugs),
                )
                cur.executemany(_insert_sql(table), [_row_values(row) for row in rows])
                _reset_id_sequence(cur, table)

    logger.info(
        "Fed %s product(s) into %s (overwrote %s existing row(s)). Snapshot: %s",
        len(rows),
        table,
        len(previous),
        snapshot_path,
    )
    return 0


def revert(
    snapshot_path: Path = PRODUCTS_SNAPSHOT_JSON,
    *,
    database_url: str | None = None,
    table: str = PRODUCTS_TABLE,
) -> int:
    ensure_directories()
    if not snapshot_path.exists():
        logger.error("No snapshot at %s — nothing to revert.", snapshot_path)
        return 1

    snapshot = load_snapshot(snapshot_path)
    fed_ids = [int(item) for item in snapshot.get("fed_ids") or []]
    previous_rows = list(snapshot.get("previous_rows") or [])
    url = _require_database_url(database_url)

    with _connect(url) as conn:
        with conn.transaction():
            with conn.cursor() as cur:
                if fed_ids:
                    cur.execute(
                        f"DELETE FROM {_qualified_table(table)} WHERE id = ANY(%s)",
                        (fed_ids,),
                    )
                if previous_rows:
                    cur.executemany(
                        _insert_sql(table),
                        [_row_values(row) for row in previous_rows],
                    )
                _reset_id_sequence(cur, table)

    snapshot_path.unlink()
    logger.info(
        "Reverted %s fed id(s); restored %s previous row(s). Removed %s",
        len(fed_ids),
        len(previous_rows),
        snapshot_path,
    )
    return 0


def parse_args(argv: Optional[list[str]] = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Feed watches.json into the Neon products table, or revert that feed."
    )
    parser.add_argument(
        "--feed",
        action="store_true",
        help="Insert/replace products from output/watches.json (default if no flag)",
    )
    parser.add_argument(
        "--revert",
        action="store_true",
        help="Undo the last --feed using output/products_feed_snapshot.json",
    )
    parser.add_argument(
        "--json",
        type=Path,
        default=OUTPUT_JSON,
        help="Catalog JSON to feed (default: output/watches.json)",
    )
    parser.add_argument(
        "--force",
        action="store_true",
        help="Replace an existing snapshot instead of refusing to feed again",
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
    return feed(args.json, force=args.force)


if __name__ == "__main__":
    raise SystemExit(main())
