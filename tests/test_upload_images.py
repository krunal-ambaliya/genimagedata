import json
from pathlib import Path

from upload_images import (
    apply_secure_url,
    asset_name,
    load_snapshot,
    make_public_id,
    resolve_source_path,
    restore_watch_urls,
    sources_by_id,
    update_image_map_url,
    upload,
    revert,
)


def test_asset_name_uses_prefix_and_id():
    assert asset_name(0, "timect") == "timect_0"
    assert asset_name(12, "timect") == "timect_12"


def test_public_id_includes_optional_folder():
    assert make_public_id(0, "timect", "timect/admin/products") == (
        "timect/admin/products/timect_0"
    )
    assert make_public_id(3, "timect", "") == "timect_3"


def test_resolve_source_path_prefers_original(tmp_path: Path):
    images = tmp_path / "images"
    processed = tmp_path / "processed"
    images.mkdir()
    processed.mkdir()
    original = images / "watch.png"
    original.write_bytes(b"orig")
    (processed / "watch.jpg").write_bytes(b"proc")
    assert resolve_source_path("watch.png", images, processed) == original
    original.unlink()
    assert resolve_source_path("watch.png", images, processed) == processed / "watch.jpg"


def test_apply_and_restore_urls():
    watch = {
        "id": 0,
        "image": "https://old.example/a.jpg",
        "images": ["https://old.example/a.jpg"],
        "hover_image": None,
    }
    previous = apply_secure_url(watch, "https://res.cloudinary.com/demo/timect_0.jpg")
    assert watch["image"].endswith("timect_0.jpg")
    assert watch["images"] == [watch["image"]]
    restore_watch_urls(
        watch,
        {
            "previous_image": previous["image"],
            "previous_images": previous["images"],
            "previous_hover_image": previous["hover_image"],
        },
    )
    assert watch["image"] == "https://old.example/a.jpg"


def test_sources_by_id_prefers_watch_images_json(tmp_path: Path):
    images_json = tmp_path / "watch_images.json"
    manifest = tmp_path / "manifest.json"
    images_json.write_text(
        json.dumps([{"id": 0, "image_name": "from-map.png"}]),
        encoding="utf-8",
    )
    manifest.write_text(
        json.dumps({"items": [{"id": 0, "source": "from-manifest.png"}]}),
        encoding="utf-8",
    )
    assert sources_by_id(images_json, manifest)[0] == "from-map.png"


def test_upload_and_revert_with_stubbed_cloudinary(tmp_path: Path):
    images = tmp_path / "images"
    processed = tmp_path / "processed"
    images.mkdir()
    processed.mkdir()
    source = images / "face.png"
    source.write_bytes(b"png-bytes")

    watches_path = tmp_path / "watches.json"
    images_json = tmp_path / "watch_images.json"
    snapshot = tmp_path / "cloudinary_upload_snapshot.json"
    watches_path.write_text(
        json.dumps(
            [
                {
                    "id": 0,
                    "image": "https://old.example/a.jpg",
                    "images": ["https://old.example/a.jpg"],
                    "hover_image": None,
                }
            ]
        ),
        encoding="utf-8",
    )
    images_json.write_text(
        json.dumps(
            [
                {
                    "id": 0,
                    "image_name": "face.png",
                    "image_url": "https://old.example/a.jpg",
                }
            ]
        ),
        encoding="utf-8",
    )

    uploaded: list[str] = []
    deleted: list[str] = []

    def fake_upload(path: Path, public_id: str, folder: str) -> dict:
        uploaded.append(public_id)
        return {
            "public_id": public_id,
            "secure_url": f"https://res.cloudinary.com/demo/{public_id}.jpg",
        }

    def fake_destroy(public_id: str) -> dict:
        deleted.append(public_id)
        return {"result": "ok"}

    assert (
        upload(
            watches_path,
            snapshot,
            images_dir=images,
            processed_dir=processed,
            images_json=images_json,
            prefix="timect",
            folder="timect/admin/products",
            uploader=fake_upload,
            configure=False,
        )
        == 0
    )
    assert uploaded == ["timect/admin/products/timect_0"]
    watches = json.loads(watches_path.read_text(encoding="utf-8"))
    assert watches[0]["image"].endswith("timect_0.jpg")
    loaded = load_snapshot(snapshot)
    assert loaded["items"][0]["public_id"] == "timect/admin/products/timect_0"
    assert loaded["items"][0]["previous_image"] == "https://old.example/a.jpg"

    assert (
        revert(
            snapshot,
            watches_path,
            images_json,
            destroyer=fake_destroy,
            configure=False,
        )
        == 0
    )
    assert deleted == ["timect/admin/products/timect_0"]
    assert not snapshot.exists()
    watches = json.loads(watches_path.read_text(encoding="utf-8"))
    assert watches[0]["image"] == "https://old.example/a.jpg"
    image_map = json.loads(images_json.read_text(encoding="utf-8"))
    assert image_map[0]["image_url"] == "https://old.example/a.jpg"


def test_update_image_map_url_returns_previous():
    entries = [{"id": 2, "image_url": "old"}]
    assert update_image_map_url(entries, 2, "new") == "old"
    assert entries[0]["image_url"] == "new"
