# Implementation Plan: Watch Image → JSON Data Automation

## 1. Goal

Convert ~50 wrist watch images into structured JSON product data (matching your target schema) using a free/low-cost AI pipeline — no manual data entry.

**Input:** 50 watch images (dial, case, straps visible)
**Output:** A single `watches.json` file with one object per watch, matching your schema (name, brand, specifications, dial/hands details, movement, style tags, etc.)
**Dummy fields:** `price`, `image` URLs (Cloudinary links), `id`, `slug` — auto-generated, not AI-derived
**AI-derived fields:** everything visually inferable — brand/model guess, dial color, hands, case material, style, gender, hour markers, etc.

---

## 2. Architecture Overview

```
[Images folder] 
      │
      ▼
[Python script: batch loader] ──► [Pillow: resize/compress each image]
      │
      ▼
[Gemini 2.5 Flash-Lite Vision API] ──► returns structured JSON per image
      │
      ▼
[Pydantic model] ──► validates & coerces AI output into your exact schema
      │
      ▼
[Post-processor] ──► injects dummy id/slug/price/image fields
      │
      ▼
[watches.json] ──► optional export to Google Sheets for human review
```

Each watch image is processed **independently** in a loop — this keeps the pipeline simple, resumable, and easy to debug if one image fails.

---

## 3. Tools & Setup

| Tool | Purpose | Setup |
|---|---|---|
| Python 3.10+ | Orchestration | `python3 -m venv venv && source venv/bin/activate` |
| `google-generativeai` | Gemini API SDK | `pip install google-generativeai` |
| Pillow | Resize/compress images before sending (keeps free-tier requests fast & cheap) | `pip install pillow` |
| Pydantic | Enforce schema, catch malformed AI output | `pip install pydantic` |
| `python-slugify` | Auto-generate slugs from names | `pip install python-slugify` |
| `gspread` + `oauth2client` (optional) | Push results to Google Sheets for review | `pip install gspread oauth2client` |

**Get a free Gemini API key:** https://aistudio.google.com/apikey (Gemini 2.5 Flash-Lite has a generous free tier — check current limits on Google AI Studio, they change periodically).

---

## 4. Folder Structure

```
watch-json-pipeline/
├── images/                  # your 50 source images (image_01.jpg ... image_50.jpg)
├── output/
│   └── watches.json         # final combined output
├── cache/                   # raw per-image AI responses (for debugging/resume)
├── models.py                 # Pydantic schema
├── gemini_client.py          # AI call wrapper
├── preprocess.py              # Pillow resizing
├── build_dataset.py          # main orchestration script
├── .env                       # GEMINI_API_KEY=xxxx
└── requirements.txt
```

---

## 5. Step-by-Step Implementation

### Step 1 — Preprocess images (Pillow)
- Resize every image to max 1024px on the longest side (Gemini doesn't need full-res, and smaller images = faster/cheaper calls).
- Convert all to JPEG for consistency.
- Store in `images/processed/`.

### Step 2 — Define the Pydantic schema
Mirror your target JSON shape exactly, so the AI response is force-fit into valid structure. Example (trimmed):

```python
from pydantic import BaseModel
from typing import List, Optional, Union

class SpecItemGrid(BaseModel):
    label: str
    value: str

class Specification(BaseModel):
    type: str  # "details" | "grid" | "text"
    title: str
    items: Optional[List[Union[str, SpecItemGrid]]] = None
    content: Optional[str] = None

class Variant(BaseModel):
    id: str
    name: str
    image: Optional[str] = None

class WatchData(BaseModel):
    name: str
    brand: str
    title: str
    subtitle: str
    sizes: List[str]
    specifications: List[Specification]
    gender: str
    rating: Optional[str] = "4.5"
    tag: Optional[str] = None
    collection: Optional[str] = None
    description: Optional[str] = None
```

This lets you catch AI hallucinations (wrong types, missing fields) immediately via `WatchData(**ai_json)`.

### Step 3 — Write the Gemini prompt (critical step)
Send the image + a strict instruction to return **only JSON**, no prose. Example prompt:

```
You are a watch cataloguing expert. Look at this wristwatch image carefully.
Return ONLY valid JSON (no markdown, no explanation) with this exact structure:
{
  "name": "...",
  "brand": "... (best guess from design cues, or 'Generic' if unknown)",
  "title": "...",
  "subtitle": "short technical one-liner e.g. Automatic watch, Ø 42mm, steel case",
  "sizes": ["38 mm", "42 mm"],
  "gender": "Men | Women | Unisex",
  "specifications": [
    {"type": "details", "title": "Case", "items": ["Material: ...", "Glass: ...", "Dimension: ..."]},
    {"type": "grid", "title": "Dial & Hands", "items": [{"label": "Dial color", "value": "..."}, {"label": "Hands", "value": "..."}]},
    {"type": "details", "title": "Movement & Functions", "items": ["Movement Type: ...", "..."]},
    {"type": "text", "title": "Strap", "content": "..."},
    {"type": "details", "title": "Style", "items": ["Category: ...", "Collection: ..."]}
  ]
}
Base every value only on what is visually evident (case shape, dial color, strap
material, hands style, markers, crown, bezel). If a detail cannot be seen, use a
reasonable inferred default rather than leaving it blank.
```

Keep the prompt **fixed** across all 50 images — only the image changes. This is what makes it a repeatable pipeline instead of ad-hoc prompting.

### Step 4 — Call Gemini per image
```python
import google.generativeai as genai
from PIL import Image

genai.configure(api_key=API_KEY)
model = genai.GenerativeModel("gemini-2.5-flash-lite")

def analyze_watch(image_path: str) -> dict:
    img = Image.open(image_path)
    response = model.generate_content([PROMPT, img])
    text = response.text.strip().removeprefix("```json").removesuffix("```")
    return json.loads(text)
```

- Wrap in try/except with retry (2–3 attempts) since free-tier vision models occasionally return malformed JSON or hit rate limits.
- Cache each raw response to `cache/{filename}.json` so a crash mid-run doesn't force a full restart.

### Step 5 — Validate with Pydantic
```python
try:
    validated = WatchData(**raw_json)
except ValidationError as e:
    log_error(image_path, e)
    continue  # or queue for manual fix
```

### Step 6 — Inject dummy/derived fields
```python
def enrich(i: int, validated: WatchData, image_path: str) -> dict:
    slug = slugify(validated.name)
    return {
        "id": i,
        "slug": slug,
        "is_main_product": i == 1,
        "is_new_arrival": False,
        "is_recommended": False,
        "is_related": False,
        **validated.dict(),
        "price": "₹0.00",  # placeholder, fill manually later
        "image": f"https://your-cdn.com/watches/{slug}.jpg",
        "images": [f"https://your-cdn.com/watches/{slug}.jpg"],
        "variants": [],
        "code": None,
        "hover_image": None
    }
```

### Step 7 — Assemble final JSON
Loop over all 50 processed images → validate → enrich → append to a list → dump to `output/watches.json` with `json.dump(data, f, indent=2, ensure_ascii=False)`.

### Step 8 — (Optional) Push to Google Sheets for human review
Flatten key fields (name, brand, dial color, gender, rating) into rows using `gspread`, so you or a teammate can eyeball/correct AI guesses before using the JSON in production. Corrections can be re-imported by matching on `slug`.

---

## 6. Rate Limits & Cost Control

- Gemini 2.5 Flash-Lite free tier has per-minute and per-day request caps — check current numbers in Google AI Studio before running, since they're adjusted over time.
- Add a `time.sleep(2–4)` between calls to stay comfortably under rate limits for 50 images.
- Run in one sitting; total runtime for 50 images should be a few minutes including sleeps.

---

## 7. Error Handling Strategy

| Failure | Handling |
|---|---|
| Malformed JSON from AI | Strip markdown fences, retry once, then log & skip |
| Pydantic validation error | Log field + image, continue loop, review manually later |
| Rate limit hit (429) | Exponential backoff (sleep 10s, 30s, 60s) and retry |
| Ambiguous/blurry image | AI still returns best-guess JSON; flag `rating: "N/A"` fields for manual review pass |

---

## 8. Timeline Estimate

| Task | Time |
|---|---|
| Environment + API key setup | 15 min |
| Write Pydantic schema | 30 min |
| Write & tune Gemini prompt (test on 3–5 images) | 45–60 min |
| Build full pipeline script | 1–1.5 hrs |
| Run on all 50 images + review output | 30–45 min |
| **Total** | **~3–4 hours** for a working, reusable pipeline |

---

## 9. Reusability

Once built, this pipeline is not a one-off — dropping new watch images into `images/` and re-running `build_dataset.py` regenerates/extends `watches.json` automatically, making it usable for future product catalog updates.

---

## 10. Next Steps

1. Get a Gemini API key from Google AI Studio.
2. Set up the folder structure above.
3. I can write the full working Python scripts (`models.py`, `gemini_client.py`, `build_dataset.py`) ready to run against your 50 images — just say the word and share (or point me to) the images folder.
