"""Revert/delete the 2 temp products from Cloudinary and Neon DB."""

from __future__ import annotations

import json
import os
from pathlib import Path
from dotenv import load_dotenv

load_dotenv()

import cloudinary
import cloudinary.uploader
import psycopg

ROOT = Path(__file__).resolve().parent
SNAPSHOT_PATH = ROOT / "output" / "temp_insert_snapshot.json"


def main():
    if not SNAPSHOT_PATH.exists():
        print("No temp snapshot found. Nothing to revert.")
        return

    snapshot = json.loads(SNAPSHOT_PATH.read_text(encoding="utf-8"))
    inserted_ids = snapshot.get("inserted_ids", [])
    cloudinary_items = snapshot.get("cloudinary", [])

    # 1. Cloudinary revert
    cloudinary.config(
        cloud_name=os.getenv("CLOUDINARY_CLOUD_NAME"),
        api_key=os.getenv("CLOUDINARY_API_KEY"),
        api_secret=os.getenv("CLOUDINARY_API_SECRET"),
        secure=True,
    )
    for item in cloudinary_items:
        pub_id = item["public_id"]
        print(f"Deleting from Cloudinary: {pub_id}")
        try:
            res = cloudinary.uploader.destroy(pub_id, invalidate=True)
            print(f" -> Result: {res}")
        except Exception as exc:
            print(f" -> Error: {exc}")

    # 2. Database revert
    db_url = os.getenv("DATABASE_URL")
    if inserted_ids and db_url:
        print(f"Deleting from Neon DB IDs: {inserted_ids}")
        with psycopg.connect(db_url) as conn:
            with conn.cursor() as cur:
                cur.execute(
                    'DELETE FROM "products" WHERE id = ANY(%s);',
                    (inserted_ids,),
                )
                print(f" -> Deleted {cur.rowcount} row(s)")

    SNAPSHOT_PATH.unlink(missing_ok=True)
    print("Revert complete.")


if __name__ == "__main__":
    main()

