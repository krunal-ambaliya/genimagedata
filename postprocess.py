"""Inject dummy catalog fields and keep slugs unique."""

from __future__ import annotations

from pathlib import Path
from typing import Iterable

from slugify import slugify

from config import CDN_BASE_URL, DEFAULT_PRICE
from models import WatchData, WatchProduct


def make_slug(name: str, used: set[str]) -> str:
    base = slugify(name) or "watch"
    slug = base
    index = 2
    while slug in used:
        slug = f"{base}-{index}"
        index += 1
    used.add(slug)
    return slug


def image_url(slug: str, cdn_base_url: str = CDN_BASE_URL) -> str:
    return f"{cdn_base_url.rstrip('/')}/{slug}.jpg"


def enrich(
    index: int,
    validated: WatchData,
    used_slugs: set[str],
    *,
    price: str = DEFAULT_PRICE,
    cdn_base_url: str = CDN_BASE_URL,
) -> WatchProduct:
    slug = make_slug(validated.name, used_slugs)
    url = image_url(slug, cdn_base_url)
    payload = validated.model_dump()
    return WatchProduct(
        id=index,
        slug=slug,
        is_main_product=index == 0,
        is_new_arrival=False,
        is_recommended=False,
        is_related=False,
        price=price,
        image=url,
        images=[url],
        variants=[],
        price_subtext=None,
        code=None,
        hover_image=None,
        status="published",
        needs_review=validated.flag_for_review(),
        **payload,
    )


def enrich_all(
    records: Iterable[tuple[int, WatchData, Path]],
    *,
    price: str = DEFAULT_PRICE,
    cdn_base_url: str = CDN_BASE_URL,
) -> list[WatchProduct]:
    used: set[str] = set()
    products: list[WatchProduct] = []
    for index, validated, _source in records:
        products.append(
            enrich(
                index,
                validated,
                used,
                price=price,
                cdn_base_url=cdn_base_url,
            )
        )
    return products
