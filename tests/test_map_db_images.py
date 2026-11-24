import json
from pathlib import Path

from map_db_images import build_update_sql, load_cloudinary_urls, write_sql_file


def test_load_cloudinary_urls_from_snapshot(tmp_path: Path):
    path = tmp_path / "cloudinary_upload_snapshot.json"
    path.write_text(
        json.dumps(
            {
                "items": [
                    {
                        "id": 0,
                        "public_id": "timect/admin/products/timect_0",
                        "secure_url": "https://res.cloudinary.com/demo/timect_0.png",
                    },
                    {"id": 1, "secure_url": ""},
                ]
            }
        ),
        encoding="utf-8",
    )
    mapping = load_cloudinary_urls(path)
    assert mapping == [
        {
            "id": 0,
            "public_id": "timect/admin/products/timect_0",
            "secure_url": "https://res.cloudinary.com/demo/timect_0.png",
        }
    ]


def test_build_update_sql_sets_image_and_images_json():
    sql = build_update_sql(
        "products",
        0,
        "https://res.cloudinary.com/dphscxzb4/image/upload/v1/timect/admin/products/timect_0.png",
    )
    assert sql.startswith('UPDATE "products" SET')
    assert '"id" = 0' in sql
    assert "timect_0.png" in sql
    assert "::jsonb" in sql


def test_write_sql_file(tmp_path: Path):
    dest = tmp_path / "map_product_images.sql"
    write_sql_file(
        [
            {
                "id": 0,
                "secure_url": "https://res.cloudinary.com/demo/timect_0.png",
            }
        ],
        dest,
    )
    text = dest.read_text(encoding="utf-8")
    assert text.startswith("-- Map already-uploaded")
    assert "BEGIN;" in text
    assert "COMMIT;" in text
    assert "timect_0.png" in text
