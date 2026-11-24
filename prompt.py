"""Fixed cataloguing prompt sent with every watch image."""

WATCH_PROMPT = """You are a watch cataloguing expert. Look at this wristwatch image carefully.
Return ONLY valid JSON (no markdown, no explanation) with this exact structure:
{
  "name": "best-guess model or descriptive product name",
  "brand": "best guess from design cues, logos, or typography, or 'Generic' if unknown",
  "title": "catalog title, usually Brand + Model",
  "subtitle": "short technical one-liner e.g. Automatic watch, Ø 42mm, steel case",
  "sizes": ["38 mm", "42 mm"],
  "gender": "Men | Women | Unisex",
  "rating": "4.5",
  "tag": "optional short tag such as Automatic / Chronograph / Quartz, or null",
  "collection": "optional collection name if visually or stylistically obvious, else null",
  "description": "2-3 sentence product description based only on visible design",
  "specifications": [
    {
      "type": "details",
      "title": "Case",
      "items": [
        "Material: Stainless steel",
        "Glass: Mineral crystal",
        "Dimension: 40.00 mm",
        "Water Resistance: 5 bar (50 m)"
      ]
    },
    {
      "type": "grid",
      "title": "Dial & Hands",
      "items": [
        {"label": "Dial color", "value": "..."},
        {"label": "Hands", "value": "..."},
        {"label": "Hour markers", "value": "..."},
        {"label": "Indices", "value": "..."}
      ]
    },
    {
      "type": "details",
      "title": "Movement & Functions",
      "items": [
        "Movement Type: ...",
        "Functions: ...",
        "Complications: ..."
      ]
    },
    {
      "type": "text",
      "title": "Strap",
      "content": "material, color, clasp/buckle style, and any visible stitching or texture"
    },
    {
      "type": "details",
      "title": "Style",
      "items": [
        "Category: ...",
        "Collection: ...",
        "Occasion: ..."
      ]
    }
  ]
}

Rules:
- Base every value only on what is visually evident (case shape, dial color, strap
  material, hands style, markers, crown, bezel, brand marks).
- If a detail cannot be seen, use a reasonable inferred default rather than leaving it blank.
- Do not invent a famous brand unless the logo, wordmark, or unmistakable design language is visible.
- sizes should be case diameter estimates in millimetres, e.g. "40 mm".
- gender must be exactly one of: Men, Women, Unisex.
- Each specification title appears EXACTLY once. Never emit two "Case" sections.
- Inside a section, each field key appears EXACTLY once (one Material, one Glass,
  one Dimension, one Water Resistance). Do not repeat the same line.
- Use these exact Case values when they apply (do not invent alternate phrasing):
  Material: Stainless steel | Titanium | Rose gold | Yellow gold | Ceramic | Bronze
            | Stainless steel and rose gold PVD bezel
            | Stainless steel and ceramic bezel
  Glass: Sapphire crystal | Scratch-resistant sapphire crystal | Mineral crystal
         | Acrylic / Hesalite
  Dimension: 34.00 mm | 36.00 mm | 38.00 mm | 39.00 mm | 40.00 mm | 41.00 mm
             | 42.00 mm | 43.00 mm | 44.00 mm | 45.00 mm
  Water Resistance: 3 bar (30 m) | 5 bar (50 m) | 10 bar (100 m)
                    | 20 bar (200 m) | 30 bar (300 m)
  Movement Type: Quartz | Automatic | Manual winding | Kinetic | Solar
- Return a single JSON object only.
"""
