from gemini_client import (
    RequestRateLimiter,
    _is_unavailable_model,
    extract_json,
    model_candidates,
    resolve_model_name,
)


def test_extract_json_strips_fences():
    payload = extract_json('```json\n{"name": "Submariner", "brand": "Rolex"}\n```')
    assert payload["name"] == "Submariner"
    assert payload["brand"] == "Rolex"


def test_extract_json_ignores_prose_around_object():
    payload = extract_json('Sure, here you go:\n{"name": "Datejust"}\nThanks')
    assert payload == {"name": "Datejust"}


def test_retired_model_is_remapped():
    assert resolve_model_name("gemini-2.5-flash-lite") == "gemini-3.5-flash-lite"


def test_model_candidates_dedupe_preferred_first():
    assert model_candidates("gemini-3.5-flash-lite")[0] == "gemini-3.5-flash-lite"
    assert model_candidates("gemini-3.5-flash-lite").count("gemini-3.5-flash-lite") == 1


def test_unavailable_model_detection():
    err = RuntimeError(
        "404 This model models/gemini-2.5-flash-lite is no longer available to new users."
    )
    assert _is_unavailable_model(err) is True


def test_rate_limiter_spaces_calls_at_twelve_per_minute():
    now = [0.0]
    sleeps: list[float] = []

    def clock() -> float:
        return now[0]

    def sleeper(seconds: float) -> None:
        sleeps.append(seconds)
        now[0] += seconds

    limiter = RequestRateLimiter(max_per_minute=12)
    for _ in range(12):
        limiter.wait(clock=clock, sleeper=sleeper)

    assert sleeps == [5.0] * 11
    assert now[0] == 55.0

    limiter.wait(clock=clock, sleeper=sleeper)
    assert sleeps[-1] == 5.0
    assert now[0] == 60.0
    assert len(limiter._started_at) == 12


def test_rate_limiter_caps_burst_at_twelve_in_a_minute():
    now = [0.0]
    sleeps: list[float] = []

    def clock() -> float:
        return now[0]

    def sleeper(seconds: float) -> None:
        sleeps.append(seconds)
        now[0] += seconds

    limiter = RequestRateLimiter(max_per_minute=12)
    limiter.min_interval = 0.0
    for _ in range(12):
        limiter.wait(clock=clock, sleeper=sleeper)

    assert sleeps == []
    limiter.wait(clock=clock, sleeper=sleeper)
    assert sleeps == [60.0]
