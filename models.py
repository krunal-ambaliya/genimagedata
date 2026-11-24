"""Pydantic schema that force-fits Gemini output into the catalog JSON shape."""

from __future__ import annotations

import re
from typing import Any, Literal, Optional, Union

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from spec_normalize import normalize_specifications

SpecType = Literal["details", "grid", "text"]
Gender = Literal["Men", "Women", "Unisex"]


class SpecItemGrid(BaseModel):
    model_config = ConfigDict(extra="ignore")

    label: str
    value: str

    @field_validator("label", "value", mode="before")
    @classmethod
    def stringify(cls, value: Any) -> str:
        if value is None:
            return ""
        return str(value).strip()


class Specification(BaseModel):
    model_config = ConfigDict(extra="ignore")

    type: SpecType
    title: str
    items: Optional[list[Union[str, SpecItemGrid]]] = None
    content: Optional[str] = None

    @field_validator("title", mode="before")
    @classmethod
    def clean_title(cls, value: Any) -> str:
        return str(value or "").strip() or "Details"

    @field_validator("type", mode="before")
    @classmethod
    def normalize_type(cls, value: Any) -> str:
        text = str(value or "details").strip().lower()
        if text in {"detail", "details", "list", "bullets"}:
            return "details"
        if text in {"grid", "kv", "key-value", "pairs"}:
            return "grid"
        if text in {"text", "paragraph", "body"}:
            return "text"
        return "details"

    @field_validator("items", mode="before")
    @classmethod
    def normalize_items(cls, value: Any) -> Any:
        if value is None:
            return None
        if isinstance(value, str):
            return [value]
        if not isinstance(value, list):
            return [str(value)]

        normalized: list[Any] = []
        for item in value:
            if isinstance(item, dict):
                label = item.get("label") or item.get("key") or item.get("name")
                raw_value = item.get("value") or item.get("text") or item.get("content")
                if label is not None:
                    normalized.append(
                        {"label": str(label), "value": "" if raw_value is None else str(raw_value)}
                    )
                    continue
            if item is None:
                continue
            normalized.append(str(item).strip())
        return normalized or None

    @field_validator("content", mode="before")
    @classmethod
    def clean_content(cls, value: Any) -> Optional[str]:
        if value is None:
            return None
        text = str(value).strip()
        return text or None

    @model_validator(mode="after")
    def coerce_shape(self) -> "Specification":
        if self.type == "text":
            if not self.content:
                if self.items:
                    parts: list[str] = []
                    for item in self.items:
                        if isinstance(item, SpecItemGrid):
                            parts.append(f"{item.label}: {item.value}")
                        else:
                            parts.append(str(item))
                    self.content = "; ".join(parts)
                else:
                    self.content = "Not specified"
            self.items = None
            return self

        if not self.items:
            if self.content:
                self.items = [self.content]
                self.content = None
            else:
                self.items = ["Not specified"]

        if self.type == "grid":
            grid_items: list[SpecItemGrid] = []
            for item in self.items or []:
                if isinstance(item, SpecItemGrid):
                    grid_items.append(item)
                    continue
                text = str(item)
                if ":" in text:
                    label, value = text.split(":", 1)
                    grid_items.append(SpecItemGrid(label=label.strip(), value=value.strip()))
                else:
                    grid_items.append(SpecItemGrid(label=text, value=""))
            self.items = grid_items
            self.content = None
            return self

        string_items: list[str] = []
        for item in self.items or []:
            if isinstance(item, SpecItemGrid):
                string_items.append(f"{item.label}: {item.value}".strip(": "))
            else:
                string_items.append(str(item))
        self.items = string_items
        self.content = None
        return self


class Variant(BaseModel):
    model_config = ConfigDict(extra="ignore")

    id: str
    name: str
    image: Optional[str] = None


class WatchData(BaseModel):
    """AI-derived fields only — dummy catalog fields are injected later."""

    model_config = ConfigDict(extra="ignore")

    name: str
    brand: str
    title: str
    subtitle: str
    sizes: list[str] = Field(default_factory=list)
    specifications: list[Specification] = Field(default_factory=list)
    gender: Gender = "Unisex"
    rating: Optional[str] = "4.5"
    tag: Optional[str] = None
    collection: Optional[str] = None
    description: Optional[str] = None

    @field_validator("name", "brand", "title", "subtitle", mode="before")
    @classmethod
    def required_text(cls, value: Any) -> str:
        return str(value or "").strip()

    @field_validator("name")
    @classmethod
    def name_not_empty(cls, value: str) -> str:
        if not value:
            raise ValueError("name is required")
        return value

    @field_validator("brand", mode="before")
    @classmethod
    def default_brand(cls, value: Any) -> str:
        text = str(value or "").strip()
        return text or "Generic"

    @field_validator("title", mode="before")
    @classmethod
    def default_title(cls, value: Any, info: Any) -> str:
        text = str(value or "").strip()
        if text:
            return text
        data = info.data if hasattr(info, "data") else {}
        return str(data.get("name") or "Watch").strip()

    @field_validator("subtitle", mode="before")
    @classmethod
    def default_subtitle(cls, value: Any) -> str:
        return str(value or "").strip() or "Wristwatch"

    @field_validator("sizes", mode="before")
    @classmethod
    def normalize_sizes(cls, value: Any) -> list[str]:
        if value is None or value == "":
            return []
        if isinstance(value, (int, float)):
            return [_format_size(value)]
        if isinstance(value, str):
            parts = re.split(r"[,/;|]", value)
            return [_format_size(part) for part in parts if str(part).strip()]
        if isinstance(value, list):
            return [_format_size(item) for item in value if str(item).strip()]
        return [_format_size(value)]

    @field_validator("gender", mode="before")
    @classmethod
    def normalize_gender(cls, value: Any) -> str:
        text = str(value or "").strip().lower()
        if text in {"m", "man", "men", "male", "mens", "men's", "gentleman"}:
            return "Men"
        if text in {"w", "woman", "women", "female", "womens", "women's", "lady", "ladies"}:
            return "Women"
        return "Unisex"

    @field_validator("rating", mode="before")
    @classmethod
    def normalize_rating(cls, value: Any) -> Optional[str]:
        if value is None or value == "":
            return "4.5"
        text = str(value).strip()
        return text or "4.5"

    @field_validator("tag", "collection", "description", mode="before")
    @classmethod
    def optional_text(cls, value: Any) -> Optional[str]:
        if value is None:
            return None
        text = str(value).strip()
        return text or None

    @model_validator(mode="after")
    def ensure_specifications(self) -> "WatchData":
        cleaned = normalize_specifications(self.specifications)
        if cleaned:
            self.specifications = [Specification.model_validate(item) for item in cleaned]
        else:
            self.specifications = [
                Specification(type="details", title="Case", items=["Not specified"]),
                Specification(
                    type="grid",
                    title="Dial & Hands",
                    items=[SpecItemGrid(label="Dial color", value="Not specified")],
                ),
                Specification(type="text", title="Strap", content="Not specified"),
            ]
        return self

    def flag_for_review(self) -> bool:
        if self.brand.lower() in {"generic", "unknown", "n/a", "na"}:
            return True
        if (self.rating or "").upper() in {"N/A", "NA"}:
            return True
        if self.name.lower() in {"watch", "wristwatch", "unknown watch"}:
            return True
        return False


class WatchProduct(WatchData):
    """Full catalog record after dummy/derived fields are injected."""

    id: int
    slug: str
    is_main_product: bool = False
    is_new_arrival: bool = False
    is_recommended: bool = False
    is_related: bool = False
    price: str = "₹0.00"
    image: str
    images: list[str] = Field(default_factory=list)
    variants: list[Variant] = Field(default_factory=list)
    price_subtext: Optional[str] = None
    code: Optional[str] = None
    hover_image: Optional[str] = None
    status: str = "published"
    needs_review: bool = False

    def to_db_dict(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "slug": self.slug,
            "is_main_product": self.is_main_product,
            "is_new_arrival": self.is_new_arrival,
            "is_recommended": self.is_recommended,
            "is_related": self.is_related,
            "name": self.name,
            "price": self.price,
            "image": self.image,
            "brand": self.brand,
            "title": self.title,
            "subtitle": self.subtitle,
            "price_subtext": self.price_subtext,
            "sizes": self.sizes,
            "images": self.images,
            "variants": [v.model_dump() if hasattr(v, "model_dump") else v for v in self.variants],
            "specifications": [
                s.model_dump() if hasattr(s, "model_dump") else s for s in self.specifications
            ],
            "tag": self.tag,
            "code": self.code,
            "collection": self.collection,
            "description": self.description,
            "gender": self.gender,
            "rating": self.rating,
            "hover_image": self.hover_image,
            "status": self.status,
        }


def _format_size(value: Any) -> str:
    text = str(value).strip()
    match = re.search(r"(\d+(?:\.\d+)?)\s*(mm|cm)?", text, flags=re.IGNORECASE)
    if match:
        number, unit = match.group(1), (match.group(2) or "mm")
        return f"{number} {unit.lower()}"
    return text
