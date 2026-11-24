"""Canonicalize watch specifications to the admin preset vocabulary.

Gemini often emits the same field twice (or the same section twice) and uses
free-form values like "40 mm" / "Mineral Crystal" / "50 meters / 5 ATM".
Those break the admin PresetDropdown (duplicate React keys) and do not match
the site's select options. This module is the query-builder cleanup step.
"""

from __future__ import annotations

import re
from typing import Any

MATERIAL_PRESETS = [
    "Stainless steel",
    "Titanium",
    "Rose gold",
    "Yellow gold",
    "Ceramic",
    "Bronze",
    "Stainless steel and rose gold PVD bezel",
    "Stainless steel and ceramic bezel",
]

GLASS_PRESETS = [
    "Sapphire crystal",
    "Scratch-resistant sapphire crystal",
    "Mineral crystal",
    "Acrylic / Hesalite",
]

DIMENSION_PRESETS = [
    "34.00 mm",
    "36.00 mm",
    "38.00 mm",
    "39.00 mm",
    "40.00 mm",
    "41.00 mm",
    "42.00 mm",
    "43.00 mm",
    "44.00 mm",
    "45.00 mm",
]

WATER_PRESETS = [
    "3 bar (30 m)",
    "5 bar (50 m)",
    "10 bar (100 m)",
    "20 bar (200 m)",
    "30 bar (300 m)",
]

MOVEMENT_PRESETS = [
    "Quartz",
    "Automatic",
    "Manual winding",
    "Kinetic",
    "Solar",
]

POWER_PRESETS = [
    "N/A (Quartz)",
    "~40 hours",
    "~70 hours",
    "~72 hours",
    "~80 hours",
    "3 days",
    "5 days",
]

# Case / movement detail keys that must appear at most once per section.
_DETAIL_KEY_ALIASES = {
    "material": "Material",
    "case material": "Material",
    "glass": "Glass",
    "crystal": "Glass",
    "dimension": "Dimension",
    "dimensions": "Dimension",
    "diameter": "Dimension",
    "case size": "Dimension",
    "water resistance": "Water Resistance",
    "water resistant": "Water Resistance",
    "wr": "Water Resistance",
    "thickness": "Thickness",
    "lug width": "Lug width",
    "lugwidth": "Lug width",
    "movement type": "Movement Type",
    "movement": "Movement Type",
    "caliber": "Caliber",
    "calibre": "Caliber",
    "power reserve": "Power Reserve",
    "accuracy": "Accuracy",
    "functions": "Functions",
    "category": "Category",
    "collection": "Collection",
    "occasion": "Occasion",
}

_GRID_LABEL_ALIASES = {
    "dial color": "Dial color",
    "dial colour": "Dial color",
    "color": "Dial color",
    "colour": "Dial color",
    "hands": "Hands",
    "hour markers": "Hour markers",
    "markers": "Hour markers",
    "indices": "Hour markers",
    "index": "Hour markers",
    "specificities": "Specificities",
}


def _ci_match(value: str, presets: list[str]) -> str | None:
    needle = value.strip().lower()
    if not needle:
        return None
    for preset in presets:
        if preset.lower() == needle:
            return preset
    return None


def _parse_mm(value: str) -> float | None:
    match = re.search(r"(\d+(?:\.\d+)?)\s*(?:mm)?", value.replace(",", "."), flags=re.I)
    if not match:
        return None
    try:
        return float(match.group(1))
    except ValueError:
        return None


def _parse_water_metres(value: str) -> float | None:
    lower = value.lower()
    metres = re.search(r"(\d+(?:\.\d+)?)\s*(?:m|meter|meters|metre|metres)\b", lower)
    if metres:
        try:
            return float(metres.group(1))
        except ValueError:
            return None
    pressure = re.search(r"(\d+(?:\.\d+)?)\s*(?:atm|bar)\b", lower)
    if pressure:
        try:
            return float(pressure.group(1)) * 10
        except ValueError:
            return None
    return None


def match_dimension(value: str) -> str:
    exact = _ci_match(value, DIMENSION_PRESETS)
    if exact:
        return exact
    mm = _parse_mm(value)
    if mm is None:
        return value.strip()
    for preset in DIMENSION_PRESETS:
        if _parse_mm(preset) == mm:
            return preset
    return f"{mm:.2f} mm"


def match_water(value: str) -> str:
    exact = _ci_match(value, WATER_PRESETS)
    if exact:
        return exact
    metres = _parse_water_metres(value)
    if metres is None:
        return value.strip()
    for preset in WATER_PRESETS:
        if _parse_water_metres(preset) == metres:
            return preset
    return value.strip()


def match_material(value: str) -> str:
    exact = _ci_match(value, MATERIAL_PRESETS)
    if exact:
        return exact
    lowered = value.strip().lower()
    if lowered in {"steel", "ss"}:
        return "Stainless steel"
    if "ceramic" in lowered and "steel" in lowered:
        for preset in MATERIAL_PRESETS:
            pl = preset.lower()
            if "ceramic" in pl and "steel" in pl:
                return preset
    if "rose" in lowered and "steel" in lowered:
        for preset in MATERIAL_PRESETS:
            pl = preset.lower()
            if "rose gold" in pl and "steel" in pl:
                return preset
    return value.strip()


def match_glass(value: str) -> str:
    return _ci_match(value, GLASS_PRESETS) or value.strip()


def match_movement(value: str) -> str:
    return _ci_match(value, MOVEMENT_PRESETS) or value.strip()


def match_power(value: str) -> str:
    return _ci_match(value, POWER_PRESETS) or value.strip()


def _canonical_detail_key(raw_key: str) -> str:
    return _DETAIL_KEY_ALIASES.get(raw_key.strip().lower(), raw_key.strip().title())


def _canonical_grid_label(raw_label: str) -> str:
    return _GRID_LABEL_ALIASES.get(raw_label.strip().lower(), raw_label.strip())


def _normalize_detail_value(key: str, value: str) -> str:
    if key == "Material":
        return match_material(value)
    if key == "Glass":
        return match_glass(value)
    if key == "Dimension":
        return match_dimension(value)
    if key == "Water Resistance":
        return match_water(value)
    if key == "Movement Type":
        return match_movement(value)
    if key == "Power Reserve":
        return match_power(value)
    if key == "Functions":
        parts = [part.strip() for part in re.split(r"[,;/]", value) if part.strip()]
        seen: set[str] = set()
        unique: list[str] = []
        for part in parts:
            folded = part.lower()
            if folded in seen:
                continue
            seen.add(folded)
            unique.append(part)
        return ", ".join(unique)
    return value.strip()


def _split_detail_item(item: Any) -> tuple[str, str] | None:
    if item is None:
        return None
    if isinstance(item, dict):
        label = str(item.get("label") or item.get("key") or item.get("name") or "").strip()
        raw_value = item.get("value") or item.get("text") or item.get("content") or ""
        if not label:
            return None
        return label, str(raw_value).strip()
    text = str(item).strip()
    if not text:
        return None
    if ":" in text:
        key, value = text.split(":", 1)
        return key.strip(), value.strip()
    return text, ""


def dedupe_detail_items(items: list[Any] | None) -> list[str]:
    """Keep the first occurrence of each Case/Movement field key."""
    if not items:
        return []
    seen: set[str] = set()
    result: list[str] = []
    for item in items:
        parsed = _split_detail_item(item)
        if parsed is None:
            continue
        raw_key, raw_value = parsed
        key = _canonical_detail_key(raw_key)
        folded = key.lower()
        if folded in seen:
            continue
        seen.add(folded)
        value = _normalize_detail_value(key, raw_value)
        result.append(f"{key}: {value}".strip(": "))
    return result


def dedupe_grid_items(items: list[Any] | None) -> list[dict[str, str]]:
    if not items:
        return []
    seen: set[str] = set()
    result: list[dict[str, str]] = []
    for item in items:
        parsed = _split_detail_item(item)
        if parsed is None:
            continue
        raw_label, raw_value = parsed
        label = _canonical_grid_label(raw_label)
        folded = label.lower()
        if folded in seen:
            continue
        seen.add(folded)
        result.append({"label": label, "value": raw_value.strip()})
    return result


def normalize_specifications(specs: list[Any] | None) -> list[dict[str, Any]]:
    """Merge duplicate titles and drop repeated keys inside each section."""
    if not specs:
        return []

    merged: dict[str, dict[str, Any]] = {}
    order: list[str] = []

    for spec in specs:
        if spec is None:
            continue
        if hasattr(spec, "model_dump"):
            data = spec.model_dump()
        elif isinstance(spec, dict):
            data = dict(spec)
        else:
            continue

        title = str(data.get("title") or "Details").strip() or "Details"
        spec_type = str(data.get("type") or "details").strip().lower()
        key = title.lower()

        if key not in merged:
            merged[key] = {
                "type": spec_type,
                "title": title,
                "items": list(data.get("items") or []),
                "content": data.get("content"),
            }
            order.append(key)
            continue

        existing = merged[key]
        extra_items = data.get("items") or []
        if extra_items:
            existing["items"] = list(existing.get("items") or []) + list(extra_items)
        extra_content = data.get("content")
        if extra_content and not existing.get("content"):
            existing["content"] = extra_content

    normalized: list[dict[str, Any]] = []
    for key in order:
        section = merged[key]
        spec_type = section["type"]
        if spec_type == "text":
            content = (section.get("content") or "").strip()
            if not content and section.get("items"):
                content = "; ".join(str(item) for item in section["items"] if item)
            normalized.append(
                {
                    "type": "text",
                    "title": section["title"],
                    "items": None,
                    "content": content or None,
                }
            )
            continue

        if spec_type == "grid":
            items = dedupe_grid_items(section.get("items"))
            normalized.append(
                {
                    "type": "grid",
                    "title": section["title"],
                    "items": items or None,
                    "content": None,
                }
            )
            continue

        items = dedupe_detail_items(section.get("items"))
        normalized.append(
            {
                "type": "details",
                "title": section["title"],
                "items": items or None,
                "content": None,
            }
        )
    return normalized
