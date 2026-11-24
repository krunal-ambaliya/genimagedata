"""Re-import human corrections from a review CSV, matching rows on slug."""

from __future__ import annotations

import argparse
import csv
import json
import logging
from pathlib import Path
from typing import Any

from config import OUTPUT_JSON

logger = logging.getLogger(__name__)

PATCHABLE_FIELDS = {
    "name",
    "brand",
    "title",
    "subtitle",
    "gender",
    "rating",
    "price",
    "tag",
    "collection",
    "description",
}


def load_json(path: Path) -> list[dict[str, Any]]:
    payload = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(payload, list):
        raise ValueError(f"{path} must contain a JSON array")
    return payload


def apply_corrections(watches: list[dict[str, Any]], csv_path: Path) -> int:
    by_slug = {str(item.get("slug")): item for item in watches if item.get("slug")}
    updated = 0

    with csv_path.open(encoding="utf-8", newline="") as handle:
        reader = csv.DictReader(handle)
        for row in reader:
            slug = (row.get("slug") or "").strip()
            if not slug or slug not in by_slug:
                continue
            record = by_slug[slug]
            changed = False
            for field in PATCHABLE_FIELDS:
                if field not in row:
                    continue
                value = (row.get(field) or "").strip()
                if value == "":
                    continue
                if str(record.get(field, "")) != value:
                    record[field] = value
                    changed = True
            if "needs_review" in row and row["needs_review"] != "":
                flag = str(row["needs_review"]).strip().lower() in {"1", "true", "yes"}
                if record.get("needs_review") != flag:
                    record["needs_review"] = flag
                    changed = True
            if changed:
                updated += 1

    return updated


def main() -> int:
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
    parser = argparse.ArgumentParser(
        description="Patch output/watches.json with corrections from a review CSV."
    )
    parser.add_argument("csv", type=Path, help="Review CSV exported by the pipeline")
    parser.add_argument(
        "--json",
        type=Path,
        default=OUTPUT_JSON,
        help="Catalog JSON to update (default: output/watches.json)",
    )
    args = parser.parse_args()

    if not args.csv.exists():
        raise SystemExit(f"CSV not found: {args.csv}")
    if not args.json.exists():
        raise SystemExit(f"JSON not found: {args.json}")

    watches = load_json(args.json)
    updated = apply_corrections(watches, args.csv)
    args.json.write_text(json.dumps(watches, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    logger.info("Updated %s record(s) in %s", updated, args.json)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
