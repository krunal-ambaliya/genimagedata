import json
from decimal import Decimal
from pathlib import Path

import pytest

from feed_products import (
    load_snapshot,
    load_watches,
    parse_rating,
    snapshot_to_jsonable,
    watch_to_row,
    write_snapshot,
)


def _watch(**overrides):
    base = {
        "id": 0,
        "slug": "timect-classic",
        "is_main_product": True,
        "is_new_arrival": False,
        "is_recommended": False,
        "is_related": False,
        "name": "Timect Classic",
        "price": "₹0.00",
        "image": "https://cdn.example.com/watches/timect-classic.jpg",
        "brand": "TIMECT",
        "title": "Timect Classic",
        "subtitle": "Quartz watch",
        "sizes": ["40 mm"],
        "images": ["https://cdn.example.com/watches/timect-classic.jpg"],
        "variants": [],
        "specifications": [
            {"type": "details", "title": "Case", "items": ["Material: Steel"], "content": None}
        ],
        "tag": "Quartz",
        "code": None,
        "collection": "Classic",
        "description": "A dress watch",
        "gender": "Men",
        "rating": "4.5",
        "hover_image": None,
        "needs_review": False,
    }
    base.update(overrides)
    return base


def test_watch_to_row_matches_products_columns():
    row = watch_to_row(_watch())
    assert row["id"] == 0
    assert row["slug"] == "timect-classic"
    assert row["is_main_product"] is True
    assert row["price"] == "₹0.00"
    assert row["price_subtext"] is None
    assert row["sizes"] == ["40 mm"]
    assert row["rating"] == Decimal("4.5")
    assert "needs_review" not in row
    assert row["hover_image"] is None


def test_watch_to_row_requires_id_slug_price():
    with pytest.raises(ValueError, match="missing id"):
        watch_to_row(_watch(id=None))
    with pytest.raises(ValueError, match="missing slug"):
        watch_to_row(_watch(slug=""))
    with pytest.raises(ValueError, match="missing price"):
        watch_to_row(_watch(price=""))


def test_parse_rating_handles_blank_and_invalid():
    assert parse_rating("4.5") == Decimal("4.5")
    assert parse_rating("") is None
    assert parse_rating(None) is None
    assert parse_rating("N/A") is None


def test_load_watches_maps_catalog(tmp_path: Path):
    path = tmp_path / "watches.json"
    path.write_text(json.dumps([_watch(), _watch(id=1, slug="other")]), encoding="utf-8")
    rows = load_watches(path)
    assert [row["id"] for row in rows] == [0, 1]
    assert rows[0]["rating"] == Decimal("4.5")


def test_snapshot_roundtrip(tmp_path: Path):
    dest = tmp_path / "products_feed_snapshot.json"
    previous = [
        snapshot_to_jsonable(
            {
                "id": 25,
                "slug": "enim-est-et-est-inci",
                "price": "₹672",
                "rating": Decimal("4.5"),
                "sizes": ["41 mm"],
            }
        )
    ]
    write_snapshot([0, 1], previous, dest)
    loaded = load_snapshot(dest)
    assert loaded["fed_ids"] == [0, 1]
    assert loaded["previous_rows"][0]["id"] == 25
    assert loaded["previous_rows"][0]["rating"] == "4.5"
