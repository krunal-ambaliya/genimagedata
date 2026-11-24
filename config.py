"""Runtime configuration loaded from the environment / .env file."""

from __future__ import annotations

import os
from pathlib import Path

from dotenv import load_dotenv

ROOT_DIR = Path(__file__).resolve().parent
load_dotenv(ROOT_DIR / ".env")

GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "").strip()
GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite").strip()

# 2.5 models are blocked for new API keys. Try these in order if the preferred
# model returns 404 / "no longer available".
GEMINI_FALLBACK_MODELS = (
    "gemini-3.5-flash-lite",
    "gemini-3.1-flash-lite",
    "gemini-3.6-flash",
    "gemini-3.5-flash",
)

RETIRED_GEMINI_MODELS = {
    "gemini-2.5-flash-lite": "gemini-3.5-flash-lite",
    "gemini-2.5-flash": "gemini-3.5-flash",
    "gemini-2.5-pro": "gemini-3.5-flash",
    "gemini-2.0-flash-lite": "gemini-3.5-flash-lite",
    "gemini-2.0-flash": "gemini-3.5-flash-lite",
    "gemini-1.5-flash": "gemini-3.5-flash-lite",
    "gemini-1.5-pro": "gemini-3.5-flash",
}
CDN_BASE_URL = os.getenv("CDN_BASE_URL", "https://your-cdn.com/watches").rstrip("/")
DEFAULT_PRICE = os.getenv("DEFAULT_PRICE", "₹0.00")

REQUEST_DELAY = float(os.getenv("REQUEST_DELAY", "0"))
# Hard cap on live Gemini calls (API limit is 15/min; stay under it).
MAX_REQUESTS_PER_MINUTE = int(os.getenv("MAX_REQUESTS_PER_MINUTE", "12"))
MAX_RETRIES = int(os.getenv("MAX_RETRIES", "3"))
MAX_IMAGE_SIDE = int(os.getenv("MAX_IMAGE_SIDE", "1024"))
JPEG_QUALITY = int(os.getenv("JPEG_QUALITY", "85"))

IMAGES_DIR = ROOT_DIR / "images"
PROCESSED_DIR = IMAGES_DIR / "processed"
CACHE_DIR = ROOT_DIR / "cache"
OUTPUT_DIR = ROOT_DIR / "output"
LOGS_DIR = ROOT_DIR / "logs"

OUTPUT_JSON = OUTPUT_DIR / "watches.json"
MANIFEST_JSON = OUTPUT_DIR / "manifest.json"
IMAGES_JSON = OUTPUT_DIR / "watch_images.json"
ERRORS_LOG = LOGS_DIR / "errors.jsonl"

DATABASE_URL = os.getenv("DATABASE_URL", "").strip()
PRODUCTS_TABLE = os.getenv("PRODUCTS_TABLE", "products").strip() or "products"
PRODUCTS_SNAPSHOT_JSON = OUTPUT_DIR / "products_feed_snapshot.json"

CLOUDINARY_URL = os.getenv("CLOUDINARY_URL", "").strip()
CLOUDINARY_CLOUD_NAME = os.getenv("CLOUDINARY_CLOUD_NAME", "").strip()
CLOUDINARY_API_KEY = os.getenv("CLOUDINARY_API_KEY", "").strip()
CLOUDINARY_API_SECRET = os.getenv("CLOUDINARY_API_SECRET", "").strip()
CLOUDINARY_PREFIX = os.getenv("CLOUDINARY_PREFIX", "timect").strip() or "timect"
CLOUDINARY_FOLDER = os.getenv("CLOUDINARY_FOLDER", "timect/admin/products").strip()
CLOUDINARY_SNAPSHOT_JSON = OUTPUT_DIR / "cloudinary_upload_snapshot.json"
IMAGE_MAP_SNAPSHOT_JSON = OUTPUT_DIR / "products_image_map_snapshot.json"
IMAGE_MAP_SQL = OUTPUT_DIR / "map_product_images.sql"

GOOGLE_SHEETS_CREDENTIALS = os.getenv("GOOGLE_SHEETS_CREDENTIALS", "").strip()
GOOGLE_SHEETS_SPREADSHEET = os.getenv(
    "GOOGLE_SHEETS_SPREADSHEET", "Watch Catalog Review"
).strip()

IMAGE_EXTENSIONS = {
    ".jpg",
    ".jpeg",
    ".png",
    ".webp",
    ".bmp",
    ".tif",
    ".tiff",
    ".heic",
    ".heif",
}

RATE_LIMIT_BACKOFF_SECONDS = (10, 30, 60)


def ensure_directories() -> None:
    """Create the folders the pipeline writes into."""
    for path in (IMAGES_DIR, PROCESSED_DIR, CACHE_DIR, OUTPUT_DIR, LOGS_DIR):
        path.mkdir(parents=True, exist_ok=True)
