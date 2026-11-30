"""Historial de los últimos 30 días completos: anomalía diaria (media del día vs. normal ±3 días, 10 años)."""
from __future__ import annotations

import json
import time
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Sequence

import pandas as pd

from calc import anomaly, heat_risk_index
from climatology import CACHE_DIR, HALF_WINDOW, YEARS, _shift_year
from openmeteo import ARCHIVE_URL, FORECAST_URL, _multi

DAYS = 30
HISTORY = Path(__file__).resolve().parent.parent / "web" / "data" / "history.json"


def _daily_normals(points: Sequence[dict], days: list[date]) -> dict[str, dict[str, float]]:
    """{id: {iso_date: media diaria histórica}} cacheado por día de ejecución."""
    CACHE_DIR.mkdir(exist_ok=True)
    cache = CACHE_DIR / f"daily_clim_{days[-1].isoformat()}.json"
    if cache.exists():
        cached = json.loads(cache.read_text(encoding="utf-8"))
        if set(cached) >= {p["id"] for p in points}:
            return cached

    series: dict[str, dict[date, float]] = {p["id"]: {} for p in points}
    first, last = days[0], days[-1]
    for year in range(days[-1].year - YEARS, days[-1].year):
        # Un solo rango por año que cubre todas las fechas objetivo con su ventana.
        start = _shift_year(first, year) - timedelta(days=HALF_WINDOW)
        end = _shift_year(last, year + (last.year - first.year)) + timedelta(days=HALF_WINDOW)
        res = _multi(ARCHIVE_URL, points, {
            "start_date": start.isoformat(), "end_date": end.isoformat(), "daily": "temperature_2m_mean",
        })
        for p, r in zip(points, res):
            for t, v in zip(r["daily"]["time"], r["daily"]["temperature_2m_mean"]):
                if v is not None:
                    series[p["id"]][date.fromisoformat(t)] = v
        time.sleep(1)

    normals: dict[str, dict[str, float]] = {}
    for pid, s in series.items():
        sr = pd.Series(s)
        normals[pid] = {}
        for d in days:
            vals = []
            for year in range(d.year - YEARS, d.year):
                c = _shift_year(d, year)
                vals += [sr.get(c + timedelta(days=k)) for k in range(-HALF_WINDOW, HALF_WINDOW + 1)]
            vals = [v for v in vals if v is not None and not pd.isna(v)]
            normals[pid][d.isoformat()] = round(sum(vals) / len(vals), 2) if vals else None
    cache.write_text(json.dumps(normals), encoding="utf-8")
    return normals


def build_history(points: Sequence[dict], today_local: date) -> dict:
    res = _multi(FORECAST_URL, points, {
        "daily": "temperature_2m_mean,apparent_temperature_max,uv_index_max,relative_humidity_2m_mean",
        "past_days": DAYS, "forecast_days": 1,
    })
    days = [today_local - timedelta(days=DAYS - i) for i in range(DAYS)]  # ayer -30 ... ayer
    iso = [d.isoformat() for d in days]
    normals = _daily_normals(points, days)

    out: dict[str, dict] = {}
    for p, r in zip(points, res):
        d = dict(zip(r["daily"]["time"], zip(
            r["daily"]["temperature_2m_mean"], r["daily"]["apparent_temperature_max"],
            r["daily"]["uv_index_max"], r["daily"]["relative_humidity_2m_mean"])))
        temp, norm, anom, app, uv, hum, risk = [], [], [], [], [], [], []
        for k in iso:
            t, a, u, h = d.get(k, (None,) * 4)
            n = normals[p["id"]].get(k)
            ok = None not in (t, a, u, h, n)
            temp.append(t); norm.append(n); app.append(a); uv.append(u); hum.append(h)
            anom.append(anomaly(t, n) if ok else None)
            risk.append(heat_risk_index(a, h, u) if ok else None)
        out[p["id"]] = {"temp": temp, "clim_mean": norm, "anomaly": anom,
                        "apparent_max": app, "uv_max": uv, "humidity": hum, "risk_index": risk}
    return {
        "schema_version": 1,
        "updated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "dates": iso,
        "note": "temp = media diaria; anomalía vs. media diaria ±3 días de los últimos 10 años; "
                "riesgo con sensación máx., UV máx. y humedad media del día.",
        "points": out,
    }


def write_history(points: Sequence[dict], today_local: date) -> None:
    try:
        data = build_history(points, today_local)
    except Exception as exc:  # el historial es secundario: se conserva el anterior
        print(f"AVISO historial: {exc}")
        return
    HISTORY.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"OK historial: {len(data['dates'])} días")
