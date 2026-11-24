"""Generate PostgreSQL INSERT / UPSERT statements for products table.

Inputs:
  - output/watches.json (catalog data & specifications)
  - output/watch_images.json (id -> source image mapping)
  - Neon DB (read-only: existing Cloudinary image URLs and prices)

Output:
  - output/insert_products.sql (does NOT execute queries)
"""

from __future__ import annotations

import json
import os
from pathlib import Path
from dotenv import load_dotenv

load_dotenv()

ROOT = Path(__file__).resolve().parent
WATCHES_JSON = ROOT / "output" / "watches.json"
WATCH_IMAGES_JSON = ROOT / "output" / "watch_images.json"
OUTPUT_SQL = ROOT / "output" / "insert_products.sql"

COLUMNS = [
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
]


def sql_str(val: str | None) -> str:
    if val is None:
        return "NULL"
    escaped = str(val).replace("'", "''")
    return f"'{escaped}'"


def sql_jsonb(val: any) -> str:
    if val is None:
        return "NULL"
    raw = json.dumps(val, ensure_ascii=False)
    escaped = raw.replace("'", "''")
    return f"'{escaped}'::jsonb"


def sql_num(val: any) -> str:
    if val is None or val == "":
        return "NULL"
    try:
        return str(float(val))
    except (ValueError, TypeError):
        return "NULL"


def sql_bool(val: bool) -> str:
    return "TRUE" if val else "FALSE"


def get_db_data() -> dict[int, dict]:
    db_url = os.getenv("DATABASE_URL")
    if not db_url:
        return {}
    try:
        import psycopg

        conn = psycopg.connect(db_url)
        cur = conn.cursor()
        cur.execute(
            "SELECT id, slug, price, image, images, price_subtext, code, status "
            "FROM products ORDER BY id;"
        )
        data = {
            r[0]: {
                "slug": r[1],
                "price": r[2],
                "image": r[3],
                "images": r[4],
                "price_subtext": r[5],
                "code": r[6],
                "status": r[7],
            }
            for r in cur.fetchall()
        }
        conn.close()
        return data
    except Exception as exc:
        print(f"Warning: Could not fetch DB data: {exc}")
        return {}


def main() -> None:
    if not WATCHES_JSON.exists():
        raise FileNotFoundError(f"Missing {WATCHES_JSON}")

    with open(WATCHES_JSON, encoding="utf-8") as f:
        watches = json.load(f)

    watch_imgs: dict[int, str] = {}
    if WATCH_IMAGES_JSON.exists():
        with open(WATCH_IMAGES_JSON, encoding="utf-8") as f:
            for item in json.load(f):
                watch_imgs[int(item["id"])] = item.get("image_name", "")

    db_rows = get_db_data()

    lines: list[str] = [
        "-- ========================================================",
        "-- Products Insert / Upsert SQL Script",
        "-- Generated based on:",
        "--   1. output/watches.json (catalog specifications & data)",
        "--   2. output/watch_images.json (source photo filename map)",
        "--   3. Neon DB products table (read-only reference)",
        f"-- Total Products: {len(watches)}",
        "-- NOTE: Safe idempotent script using ON CONFLICT (id) DO UPDATE.",
        "--       DO NOT RUN AUTOMATICALLY - for review and manual execution.",
        "-- ========================================================\n",
        "BEGIN;\n",
    ]

    cols_joined = ", ".join(f'"{c}"' for c in COLUMNS)
    update_clauses = [f'    "{c}" = EXCLUDED."{c}"' for c in COLUMNS if c != "id"]
    updates_joined = ",\n".join(update_clauses)

    for w in watches:
        wid = int(w["id"])
        db = db_rows.get(wid, {})
        source_img = watch_imgs.get(wid, "N/A")

        # Prioritize Cloudinary image URL and existing DB price if available
        has_cloudinary = db.get("image") and "cloudinary" in str(db.get("image"))
        image_url = db["image"] if has_cloudinary else w["image"]
        images_list = db["images"] if (has_cloudinary and db.get("images")) else w["images"]

        has_db_price = db.get("price") and db.get("price") != "₹0.00"
        price_val = db["price"] if has_db_price else w["price"]

        val_map = {
            "id": str(wid),
            "slug": sql_str(w["slug"]),
            "is_main_product": sql_bool(w.get("is_main_product", wid == 0)),
            "is_new_arrival": sql_bool(w.get("is_new_arrival", False)),
            "is_recommended": sql_bool(w.get("is_recommended", False)),
            "is_related": sql_bool(w.get("is_related", False)),
            "name": sql_str(w["name"]),
            "price": sql_str(price_val),
            "image": sql_str(image_url),
            "brand": sql_str(w["brand"]),
            "title": sql_str(w["title"]),
            "subtitle": sql_str(w["subtitle"]),
            "price_subtext": sql_str(w.get("price_subtext") or db.get("price_subtext")),
            "sizes": sql_jsonb(w.get("sizes", [])),
            "images": sql_jsonb(images_list),
            "variants": sql_jsonb(w.get("variants", [])),
            "specifications": sql_jsonb(w.get("specifications", [])),
            "tag": sql_str(w.get("tag")),
            "code": sql_str(w.get("code") or db.get("code")),
            "collection": sql_str(w.get("collection")),
            "description": sql_str(w.get("description")),
            "gender": sql_str(w.get("gender")),
            "rating": sql_num(w.get("rating", "4.5")),
            "hover_image": sql_str(w.get("hover_image")),
            "status": sql_str(w.get("status", "published")),
        }

        vals_joined = ", ".join(val_map[c] for c in COLUMNS)

        lines.append(f"-- --------------------------------------------------------")
        lines.append(f"-- Watch ID: {wid} | Photo: {source_img} | Model: {w['name']}")
        lines.append(f"-- --------------------------------------------------------")
        lines.append(
            f'INSERT INTO "products" ({cols_joined})\n'
            f"VALUES ({vals_joined})\n"
            f'ON CONFLICT ("id") DO UPDATE SET\n'
            f"{updates_joined};\n"
        )

    lines.append("-- Reset serial sequence for auto-increment to max id")
    lines.append(
        "SELECT setval(\n"
        "    pg_get_serial_sequence('products', 'id'),\n"
        '    GREATEST(COALESCE((SELECT MAX(id) FROM "products"), 1), 1)\n'
        ");\n"
    )
    lines.append("COMMIT;\n")

    sql_text = "\n".join(lines)
    OUTPUT_SQL.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT_SQL.write_text(sql_text, encoding="utf-8")
    print(f"Generated {len(watches)} SQL INSERT/UPSERT statements.")
    print(f"Saved to: {OUTPUT_SQL} ({OUTPUT_SQL.stat().st_size:,} bytes)")


if __name__ == "__main__":
    main()

