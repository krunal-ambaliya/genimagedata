from models import WatchData
from postprocess import enrich, make_slug


def test_unique_slugs():
    used: set[str] = set()
    assert make_slug("Royal Oak", used) == "royal-oak"
    assert make_slug("Royal Oak", used) == "royal-oak-2"


def test_enrich_injects_dummy_fields():
    watch = WatchData(
        name="Royal Oak",
        brand="Audemars Piguet",
        title="Audemars Piguet Royal Oak",
        subtitle="Automatic watch, Ø 41mm, steel case",
        sizes=["41 mm"],
        gender="Men",
    )
    product = enrich(0, watch, set(), cdn_base_url="https://cdn.example.com/watches")
    assert product.id == 0
    assert product.slug == "royal-oak"
    assert product.is_main_product is True
    assert product.price == "₹0.00"
    assert product.image == "https://cdn.example.com/watches/royal-oak.jpg"
    assert product.images == [product.image]
    assert product.variants == []
    assert product.code is None
