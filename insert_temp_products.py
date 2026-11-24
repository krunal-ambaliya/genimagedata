"""Upload 2 test watch images to Cloudinary with prefix temp_ and insert them into Neon DB."""

from __future__ import annotations

import json
import os
from decimal import Decimal
from pathlib import Path
from dotenv import load_dotenv

load_dotenv()

import cloudinary
import cloudinary.uploader
import psycopg
from psycopg.types.json import Jsonb

ROOT = Path(__file__).resolve().parent
WATCHES_JSON = ROOT / "output" / "watches.json"
WATCH_IMAGES_JSON = ROOT / "output" / "watch_images.json"
IMAGES_DIR = ROOT / "images"
PROCESSED_DIR = ROOT / "images" / "processed"
SNAPSHOT_PATH = ROOT / "output" / "temp_insert_snapshot.json"

COLUMNS = (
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


def configure_cloudinary():
    cloud_name = os.getenv("CLOUDINARY_CLOUD_NAME")
    api_key = os.getenv("CLOUDINARY_API_KEY")
    api_secret = os.getenv("CLOUDINARY_API_SECRET")
    cloudinary.config(
        cloud_name=cloud_name,
        api_key=api_key,
        api_secret=api_secret,
        secure=True,
    )


def resolve_image(image_name: str) -> Path:
    orig = IMAGES_DIR / image_name
    if orig.is_file():
        return orig
    proc = PROCESSED_DIR / image_name
    if proc.is_file():
        return proc
    raise FileNotFoundError(f"Image not found: {image_name}")


def main():
    print("1. Configuring Cloudinary...")
    configure_cloudinary()

    with open(WATCHES_JSON, encoding="utf-8") as f:
        watches = json.load(f)

    with open(WATCH_IMAGES_JSON, encoding="utf-8") as f:
        watch_imgs = {w["id"]: w["image_name"] for w in json.load(f)}

    # Target the 2 new products: IDs 47 and 48
    target_ids = [47, 48]
    selected_watches = [w for w in watches if w["id"] in target_ids]
    if len(selected_watches) < 2:
        raise ValueError(f"Could not find watches with IDs {target_ids}")

    folder = os.getenv("CLOUDINARY_FOLDER", "timect/admin/products").strip("/")
    cloudinary_results = []

    print("\n2. Uploading 2 images to Cloudinary with prefix 'temp_'...")
    for w in selected_watches:
        wid = w["id"]
        img_name = watch_imgs[wid]
        img_path = resolve_image(img_name)
        public_id = f"temp_{wid}"

        print(f"   Uploading {img_name} as {folder}/{public_id}...")
        res = cloudinary.uploader.upload(
            str(img_path),
            folder=folder,
            public_id=public_id,
            overwrite=True,
            invalidate=True,
            resource_type="image",
        )
        secure_url = res["secure_url"]
        full_public_id = res["public_id"]
        print(f"   -> Success: {secure_url}")

        # Update watch with temp_ prefix on name, slug, and new Cloudinary URL
        w["name"] = f"temp_{w['name']}"
        w["slug"] = f"temp-{w['slug']}"
        w["image"] = secure_url
        w["images"] = [secure_url]

        cloudinary_results.append(
            {
                "id": wid,
                "public_id": full_public_id,
                "secure_url": secure_url,
                "source_image": img_name,
            }
        )

    print("\n3. Connecting to Neon DB...")
    db_url = os.getenv("DATABASE_URL")
    conn = psycopg.connect(db_url)

    cols_sql = ", ".join(f'"{c}"' for c in COLUMNS)
    placeholders = ", ".join("%s" for _ in COLUMNS)
    update_clauses = ", ".join(f'"{c}" = EXCLUDED."{c}"' for c in COLUMNS if c != "id")
    insert_sql = (
        f'INSERT INTO "products" ({cols_sql})\n'
        f"VALUES ({placeholders})\n"
        f'ON CONFLICT ("id") DO UPDATE SET\n'
        f"{update_clauses};"
    )

    print("4. Inserting products into database...")
    with conn.transaction():
        with conn.cursor() as cur:
            for w in selected_watches:
                row_vals = (
                    w["id"],
                    w["slug"],
                    bool(w.get("is_main_product", False)),
                    bool(w.get("is_new_arrival", False)),
                    bool(w.get("is_recommended", False)),
                    bool(w.get("is_related", False)),
                    w["name"],
                    w.get("price", "₹0.00"),
                    w["image"],
                    w.get("brand", "TIMECT"),
                    w.get("title", w["name"]),
                    w.get("subtitle", "Wristwatch"),
                    w.get("price_subtext"),
                    Jsonb(w.get("sizes", [])),
                    Jsonb(w.get("images", [])),
                    Jsonb(w.get("variants", [])),
                    Jsonb(w.get("specifications", [])),
                    w.get("tag"),
                    w.get("code"),
                    w.get("collection"),
                    w.get("description"),
                    w.get("gender"),
                    Decimal(str(w.get("rating", "4.5"))),
                    w.get("hover_image"),
                    w.get("status", "published"),
                )
                cur.execute(insert_sql, row_vals)
                print(f"   -> Inserted/Upserted ID {w['id']}: {w['name']}")

    # Verify insertion
    print("\n5. Verifying DB records...")
    with conn.cursor() as cur:
        cur.execute(
            'SELECT id, name, slug, price, image, status FROM "products" WHERE id IN (47, 48) ORDER BY id;'
        )
        rows = cur.fetchall()
        for r in rows:
            print(f"   DB Record: id={r[0]}, name='{r[1]}', slug='{r[2]}', image='{r[4]}'")

    conn.close()

    # Save snapshot for revert/record
    snapshot = {
        "inserted_ids": target_ids,
        "cloudinary": cloudinary_results,
    }
    SNAPSHOT_PATH.write_text(json.dumps(snapshot, indent=2), encoding="utf-8")
    print(f"\nSnapshot saved to: {SNAPSHOT_PATH}")
    print("\nDone! 2 products successfully uploaded to Cloudinary and inserted into Neon DB.")


if __name__ == "__main__":
    main()

