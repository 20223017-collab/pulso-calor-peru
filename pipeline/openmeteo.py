"""Cliente mínimo de Open-Meteo con lotes, reintentos y espera exponencial."""
from __future__ import annotations

import time
from typing import Any, Iterator, Sequence

import requests

FORECAST_URL = "https://api.open-meteo.com/v1/forecast"
ARCHIVE_URL = "https://archive-api.open-meteo.com/v1/archive"
BATCH = 10  # ubicaciones por petición
TZ = "America/Lima"  # todo el Perú usa UTC-5


def _get(url: str, params: dict[str, Any], retries: int = 5) -> Any:
    delay = 5.0
    for attempt in range(retries):
        try:
            r = requests.get(url, params=params, timeout=60)
            if r.status_code == 200:
                return r.json()
            if r.status_code not in (429, 500, 502, 503, 504):
                raise RuntimeError(f"{url} -> HTTP {r.status_code}: {r.text[:200]}")
        except requests.RequestException:
            if attempt == retries - 1:
                raise
        time.sleep(delay)
        delay *= 2
    raise RuntimeError(f"{url}: reintentos agotados")


def _batches(points: Sequence[dict]) -> Iterator[Sequence[dict]]:
    for i in range(0, len(points), BATCH):
        yield points[i : i + BATCH]


def _multi(url: str, points: Sequence[dict], params: dict[str, Any]) -> list[dict]:
    out: list[dict] = []
    for chunk in _batches(points):
        p = {
            "latitude": ",".join(str(c["lat"]) for c in chunk),
            "longitude": ",".join(str(c["lon"]) for c in chunk),
            "timezone": TZ,
            **params,
        }
        data = _get(url, p)
        out.extend(data if isinstance(data, list) else [data])
        time.sleep(1.0)  # cortesía con la API
    return out


def fetch_forecast(points: Sequence[dict]) -> list[dict]:
    return _multi(FORECAST_URL, points, {
        "current": "temperature_2m,apparent_temperature,relative_humidity_2m,uv_index",
        "daily": "temperature_2m_max,temperature_2m_min,uv_index_max,apparent_temperature_max",
        "forecast_days": 7,
    })


def fetch_archive_hourly(points: Sequence[dict], start: str, end: str) -> list[dict]:
    return _multi(ARCHIVE_URL, points, {
        "start_date": start, "end_date": end, "hourly": "temperature_2m",
    })
