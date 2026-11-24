import csv
from pathlib import Path

from import_corrections import apply_corrections


def test_apply_corrections_matches_on_slug(tmp_path: Path):
    watches = [
        {"slug": "royal-oak", "name": "Royal Oak", "brand": "AP", "price": "₹0.00"},
        {"slug": "datejust", "name": "Datejust", "brand": "Rolex", "price": "₹0.00"},
    ]
    csv_path = tmp_path / "review.csv"
    with csv_path.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=["slug", "brand", "price"])
        writer.writeheader()
        writer.writerow({"slug": "royal-oak", "brand": "Audemars Piguet", "price": "₹1250000"})

    updated = apply_corrections(watches, csv_path)
    assert updated == 1
    assert watches[0]["brand"] == "Audemars Piguet"
    assert watches[0]["price"] == "₹1250000"
    assert watches[1]["brand"] == "Rolex"
