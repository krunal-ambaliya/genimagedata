from models import WatchData
from postprocess import enrich
from sheets_export import flatten_product


def test_flatten_extracts_dial_color():
    watch = WatchData(
        name="Speedmaster",
        brand="Omega",
        title="Omega Speedmaster",
        subtitle="Manual-wind chronograph",
        gender="Men",
        specifications=[
            {
                "type": "grid",
                "title": "Dial & Hands",
                "items": [
                    {"label": "Dial color", "value": "Black"},
                    {"label": "Hands", "value": "Baton"},
                ],
            }
        ],
    )
    product = enrich(2, watch, set())
    row = flatten_product(product, source_image="image_02.jpg")
    assert row["id"] == 2
    assert row["slug"] == "speedmaster"
    assert row["dial_color"] == "Black"
    assert row["hands"] == "Baton"
    assert row["source_image"] == "image_02.jpg"
