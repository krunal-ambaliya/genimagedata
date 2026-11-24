"""Optional flatten + Google Sheets export for a human review pass."""

from __future__ import annotations

import csv
import logging
from pathlib import Path
from typing import Any, Optional

from config import GOOGLE_SHEETS_CREDENTIALS, GOOGLE_SHEETS_SPREADSHEET
from models import SpecItemGrid, WatchProduct

logger = logging.getLogger(__name__)

REVIEW_HEADERS = [
    "id",
    "slug",
    "name",
    "brand",
    "title",
    "subtitle",
    "gender",
    "dial_color",
    "hands",
    "rating",
    "needs_review",
    "price",
    "source_image",
]


def _grid_value(product: WatchProduct, label: str) -> str:
    needle = label.strip().lower()
    for spec in product.specifications:
        if spec.type != "grid" or not spec.items:
            continue
        for item in spec.items:
            if isinstance(item, SpecItemGrid) and item.label.strip().lower() == needle:
                return item.value
            if isinstance(item, dict) and str(item.get("label", "")).strip().lower() == needle:
                return str(item.get("value", ""))
    return ""


def flatten_product(product: WatchProduct, source_image: str = "") -> dict[str, Any]:
    return {
        "id": product.id,
        "slug": product.slug,
        "name": product.name,
        "brand": product.brand,
        "title": product.title,
        "subtitle": product.subtitle,
        "gender": product.gender,
        "dial_color": _grid_value(product, "Dial color"),
        "hands": _grid_value(product, "Hands"),
        "rating": product.rating or "",
        "needs_review": product.needs_review,
        "price": product.price,
        "source_image": source_image,
    }


def write_review_csv(
    products: list[WatchProduct],
    dest: Path,
    sources: Optional[dict[str, str]] = None,
) -> Path:
    dest.parent.mkdir(parents=True, exist_ok=True)
    sources = sources or {}
    with dest.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=REVIEW_HEADERS)
        writer.writeheader()
        for product in products:
            writer.writerow(flatten_product(product, sources.get(product.slug, "")))
    logger.info("Wrote review CSV to %s", dest)
    return dest


def export_to_sheets(
    products: list[WatchProduct],
    sources: Optional[dict[str, str]] = None,
    credentials_path: str = GOOGLE_SHEETS_CREDENTIALS,
    spreadsheet_name: str = GOOGLE_SHEETS_SPREADSHEET,
) -> str:
    if not credentials_path:
        raise RuntimeError(
            "GOOGLE_SHEETS_CREDENTIALS is not set. Add a service-account JSON path to .env."
        )

    try:
        import gspread
        from oauth2client.service_account import ServiceAccountCredentials
    except ImportError as exc:
        raise RuntimeError(
            "gspread and oauth2client are required for Sheets export. "
            "Install them with: pip install gspread oauth2client"
        ) from exc

    scope = [
        "https://spreadsheets.google.com/feeds",
        "https://www.googleapis.com/auth/drive",
    ]
    credentials = ServiceAccountCredentials.from_json_keyfile_name(credentials_path, scope)
    client = gspread.authorize(credentials)

    try:
        sheet = client.open(spreadsheet_name).sheet1
    except gspread.SpreadsheetNotFound:
        sheet = client.create(spreadsheet_name).sheet1
        logger.info("Created spreadsheet %s", spreadsheet_name)

    rows = [REVIEW_HEADERS]
    for product in products:
        flat = flatten_product(product, (sources or {}).get(product.slug, ""))
        rows.append([flat[key] for key in REVIEW_HEADERS])

    sheet.clear()
    sheet.update("A1", rows)
    url = sheet.spreadsheet.url
    logger.info("Exported %s rows to %s", len(products), url)
    return url
