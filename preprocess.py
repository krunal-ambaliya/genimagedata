"""Resize and convert source watch images before sending them to Gemini."""

from __future__ import annotations

import logging
from pathlib import Path

from PIL import Image, ImageOps

from config import IMAGE_EXTENSIONS, IMAGES_DIR, JPEG_QUALITY, MAX_IMAGE_SIDE, PROCESSED_DIR

logger = logging.getLogger(__name__)

try:
    from pillow_heif import register_heif_opener

    register_heif_opener()
except ImportError:
    pass


def list_source_images(images_dir: Path = IMAGES_DIR) -> list[Path]:
    """Return sorted source images, ignoring the processed/ subdirectory."""
    if not images_dir.exists():
        return []

    files: list[Path] = []
    for path in images_dir.iterdir():
        if not path.is_file():
            continue
        if path.suffix.lower() in IMAGE_EXTENSIONS:
            files.append(path)
    return sorted(files, key=lambda item: item.name.lower())


def processed_path_for(source: Path, processed_dir: Path = PROCESSED_DIR) -> Path:
    return processed_dir / f"{source.stem}.jpg"


def preprocess_image(
    source: Path,
    dest: Path | None = None,
    max_side: int = MAX_IMAGE_SIDE,
    quality: int = JPEG_QUALITY,
) -> Path:
    """Resize so the longest side is `max_side` and save as JPEG."""
    dest = dest or processed_path_for(source)
    dest.parent.mkdir(parents=True, exist_ok=True)

    with Image.open(source) as image:
        image = ImageOps.exif_transpose(image)
        if image.mode not in {"RGB", "L"}:
            image = image.convert("RGB")
        elif image.mode == "L":
            image = image.convert("RGB")

        width, height = image.size
        longest = max(width, height)
        if longest > max_side:
            scale = max_side / float(longest)
            new_size = (max(1, int(width * scale)), max(1, int(height * scale)))
            image = image.resize(new_size, Image.Resampling.LANCZOS)

        image.save(dest, format="JPEG", quality=quality, optimize=True)

    logger.info("Preprocessed %s -> %s", source.name, dest.name)
    return dest


def preprocess_all(
    images_dir: Path = IMAGES_DIR,
    processed_dir: Path = PROCESSED_DIR,
    max_side: int = MAX_IMAGE_SIDE,
    quality: int = JPEG_QUALITY,
    force: bool = False,
    sources: list[Path] | None = None,
) -> list[Path]:
    """Process source images. Skip existing JPEGs unless `force` is set."""
    processed_dir.mkdir(parents=True, exist_ok=True)
    results: list[Path] = []

    sources = list(sources) if sources is not None else list_source_images(images_dir)
    if not sources:
        logger.warning("No source images found in %s", images_dir)
        return results

    for source in sources:
        dest = processed_path_for(source, processed_dir)
        if dest.exists() and not force:
            results.append(dest)
            continue
        results.append(preprocess_image(source, dest, max_side=max_side, quality=quality))

    return results


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
    written = preprocess_all()
    print(f"Processed {len(written)} image(s) into {PROCESSED_DIR}")
