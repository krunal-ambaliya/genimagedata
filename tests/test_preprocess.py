from pathlib import Path

from PIL import Image

from preprocess import preprocess_all, preprocess_image


def test_preprocess_resizes_and_converts_to_jpeg(tmp_path: Path):
    source = tmp_path / "watch.png"
    Image.new("RGBA", (2000, 800), (12, 24, 48, 255)).save(source)

    dest = preprocess_image(source, tmp_path / "out.jpg", max_side=1024, quality=80)

    assert dest.exists()
    assert dest.suffix == ".jpg"
    with Image.open(dest) as image:
        assert image.format == "JPEG"
        assert max(image.size) == 1024
        assert image.size == (1024, 409)


def test_preprocess_all_respects_source_subset(tmp_path: Path):
    images = tmp_path / "images"
    processed = tmp_path / "processed"
    images.mkdir()
    first = images / "a.png"
    second = images / "b.png"
    Image.new("RGB", (64, 64), (10, 20, 30)).save(first)
    Image.new("RGB", (64, 64), (40, 50, 60)).save(second)

    results = preprocess_all(images, processed, sources=[first])

    assert len(results) == 1
    assert results[0].name == "a.jpg"
    assert (processed / "a.jpg").exists()
    assert not (processed / "b.jpg").exists()
