from models import WatchData
from spec_normalize import (
    dedupe_detail_items,
    match_dimension,
    match_glass,
    match_material,
    match_water,
    normalize_specifications,
)


def test_maps_generated_case_values_to_admin_presets():
    assert match_material("Stainless Steel and Blue Ceramic") == (
        "Stainless steel and ceramic bezel"
    )
    assert match_glass("Mineral Crystal") == "Mineral crystal"
    assert match_dimension("40 mm") == "40.00 mm"
    assert match_water("50 meters / 5 ATM") == "5 bar (50 m)"


def test_dedupe_detail_items_keeps_first_of_each_key():
    items = dedupe_detail_items(
        [
            "Material: Stainless Steel and Blue Ceramic",
            "Material: Stainless Steel and Blue Ceramic",
            "Glass: Mineral Crystal",
            "Glass: Mineral Crystal",
            "Dimension: 40 mm",
            "Dimension: 40 mm",
            "Water Resistance: 50 meters / 5 ATM",
            "Water Resistance: 50 meters / 5 ATM",
        ]
    )
    assert items == [
        "Material: Stainless steel and ceramic bezel",
        "Glass: Mineral crystal",
        "Dimension: 40.00 mm",
        "Water Resistance: 5 bar (50 m)",
    ]


def test_normalize_merges_duplicate_case_sections():
    specs = normalize_specifications(
        [
            {
                "type": "details",
                "title": "Case",
                "items": ["Material: Stainless Steel and Blue Ceramic"],
            },
            {
                "type": "details",
                "title": "Case",
                "items": [
                    "Material: Duplicate",
                    "Glass: Mineral Crystal",
                    "Dimension: 40 mm",
                    "Water Resistance: 50 meters / 5 ATM",
                ],
            },
        ]
    )
    assert len(specs) == 1
    assert specs[0]["title"] == "Case"
    assert specs[0]["items"] == [
        "Material: Stainless steel and ceramic bezel",
        "Glass: Mineral crystal",
        "Dimension: 40.00 mm",
        "Water Resistance: 5 bar (50 m)",
    ]


def test_watch_data_normalizes_generated_query_specs():
    watch = WatchData(
        name="Timect Classic Two-Tone Watch",
        brand="Timect",
        title="Timect Classic Two-Tone",
        subtitle="Quartz watch, Ø 40mm",
        specifications=[
            {
                "type": "details",
                "title": "Case",
                "items": [
                    "Material: Stainless Steel and Blue Ceramic",
                    "Material: Stainless Steel and Blue Ceramic",
                    "Glass: Mineral Crystal",
                    "Dimension: 40 mm",
                    "Water Resistance: 50 meters / 5 ATM",
                    "Shape: Round",
                ],
            },
            {
                "type": "details",
                "title": "Case",
                "items": ["Material: Stainless Steel and Blue Ceramic"],
            },
        ],
    )
    case = next(sec for sec in watch.specifications if sec.title == "Case")
    assert case.items == [
        "Material: Stainless steel and ceramic bezel",
        "Glass: Mineral crystal",
        "Dimension: 40.00 mm",
        "Water Resistance: 5 bar (50 m)",
        "Shape: Round",
    ]
