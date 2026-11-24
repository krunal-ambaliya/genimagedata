import json
from pathlib import Path

from build_dataset import build_image_map, image_map_from_existing
from models import WatchData
from postprocess import enrich


def test_build_image_map_uses_source_name_and_catalog_url():
    watch = WatchData(
        name="Royal Oak",
        brand="Audemars Piguet",
        title="Audemars Piguet Royal Oak",
        subtitle="Automatic watch, Ø 41mm, steel case",
        gender="Men",
    )
    product = enrich(3, watch, set(), cdn_base_url="https://cdn.example.com/watches")
    mapping = build_image_map([product], {3: "image_03.png"})
    assert mapping == [
        {
            "id": 3,
            "image_name": "image_03.png",
            "image_url": "https://cdn.example.com/watches/royal-oak.jpg",
        }
    ]


def test_image_map_from_existing_joins_watches_and_manifest(tmp_path: Path):
    watches = tmp_path / "watches.json"
    manifest = tmp_path / "manifest.json"
    watches.write_text(
        json.dumps(
            [
                {"id": 1, "image": "https://cdn.example.com/watches/a.jpg"},
                {"id": 2, "image": "https://cdn.example.com/watches/b.jpg"},
            ]
        ),
        encoding="utf-8",
    )
    manifest.write_text(
        json.dumps(
            {
                "items": [
                    {"id": 1, "source": "ChatGPT Image 1.png"},
                    {"id": 2, "source": "Untitled design.jpg"},
                ]
            }
        ),
        encoding="utf-8",
    )

    mapping = image_map_from_existing(watches, manifest)
    assert mapping == [
        {
            "id": 1,
            "image_name": "ChatGPT Image 1.png",
            "image_url": "https://cdn.example.com/watches/a.jpg",
        },
        {
            "id": 2,
            "image_name": "Untitled design.jpg",
            "image_url": "https://cdn.example.com/watches/b.jpg",
        },
    ]
