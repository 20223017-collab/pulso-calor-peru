"""Climatología horaria: media de temperatura por hora del día para la misma fecha ±3 días, 10 años."""
from __future__ import annotations

import json
from datetime import date, timedelta
from pathlib import Path
from typing import Sequence

import pandas as pd

from openmeteo import fetch_archive_hourly

CACHE_DIR = Path(__file__).parent / "cache"
YEARS = 10
HALF_WINDOW = 3


def _shift_year(d: date, year: int) -> date:
    try:
        return d.replace(year=year)
    except ValueError:  # 29 feb
        return d.replace(year=year, day=28)


def climatology(points: Sequence[dict], today: date) -> dict[str, dict]:
    """Devuelve {id: {"by_hour": [24 medias], "n": muestras mínimas por hora}}. Cacheado por día."""
    CACHE_DIR.mkdir(exist_ok=True)
    cache = CACHE_DIR / f"clim_{today.year}_{today:%m-%d}.json"
    if cache.exists():
        cached = json.loads(cache.read_text(encoding="utf-8"))
        if set(cached) >= {p["id"] for p in points}:
            return cached

    # "últimos 10 años completos": año actual - 10 ... año actual - 1
    frames: dict[str, list[pd.DataFrame]] = {p["id"]: [] for p in points}
    for year in range(today.year - YEARS, today.year):
        centre = _shift_year(today, year)
        start = (centre - timedelta(days=HALF_WINDOW)).isoformat()
        end = (centre + timedelta(days=HALF_WINDOW)).isoformat()
        for p, res in zip(points, fetch_archive_hourly(points, start, end)):
            h = res["hourly"]
            frames[p["id"]].append(pd.DataFrame({"t": pd.to_datetime(h["time"]), "v": h["temperature_2m"]}))

    result: dict[str, dict] = {}
    for pid, dfs in frames.items():
        df = pd.concat(dfs).dropna()
        grp = df.groupby(df["t"].dt.hour)["v"]
        result[pid] = {
            "by_hour": [round(float(x), 2) for x in grp.mean().reindex(range(24))],
            "n": int(grp.count().min()),
        }
    cache.write_text(json.dumps(result), encoding="utf-8")
    for old in CACHE_DIR.glob("clim_*.json"):
        if old != cache and old.stat().st_mtime < cache.stat().st_mtime - 3 * 86400:
            old.unlink()
    return result
