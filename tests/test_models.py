from models import Specification, SpecItemGrid, WatchData


def test_watch_data_required_fields():
    watch = WatchData(
        name="Seamaster Diver 300M",
        brand="Omega",
        title="Omega Seamaster Diver 300M",
        subtitle="Automatic watch, Ø 42mm, steel case",
        sizes=["42 mm"],
        gender="Men",
        specifications=[
            {"type": "details", "title": "Case", "items": ["Material: Steel"]},
        ],
    )
    assert watch.brand == "Omega"
    assert watch.gender == "Men"
    assert watch.rating == "4.5"


def test_gender_and_size_coercion():
    watch = WatchData(
        name="Pilot",
        brand="Generic",
        title="Pilot",
        subtitle="Quartz",
        sizes="40mm, 42mm",
        gender="male",
    )
    assert watch.gender == "Men"
    assert watch.sizes == ["40 mm", "42 mm"]


def test_missing_brand_defaults_to_generic_and_flags_review():
    watch = WatchData(name="Watch", brand="", title="", subtitle="")
    assert watch.brand == "Generic"
    assert watch.flag_for_review() is True


def test_specification_text_from_items():
    spec = Specification(type="text", title="Strap", items=["Leather", "Brown"])
    assert spec.content == "Leather; Brown"
    assert spec.items is None


def test_specification_grid_from_strings():
    spec = Specification(
        type="grid",
        title="Dial & Hands",
        items=["Dial color: Black", "Hands: Sword"],
    )
    assert spec.items is not None
    assert isinstance(spec.items[0], SpecItemGrid)
    assert spec.items[0].label == "Dial color"
    assert spec.items[0].value == "Black"
