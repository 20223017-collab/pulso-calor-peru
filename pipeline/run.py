"""Descarga datos, calcula anomalía e índice y escribe web/data/latest.json."""
from __future__ import annotations

import json
import sys
from datetime import datetime, timezone
from pathlib import Path

from calc import anomaly, heat_risk_index, risk_level
from climatology import climatology
from history import write_history
from openmeteo import fetch_forecast
from points import POINTS

SCHEMA_VERSION = 1
DATA_DIR = Path(__file__).resolve().parent.parent / "web" / "data"
LATEST = DATA_DIR / "latest.json"


def build() -> dict:
    forecast = fetch_forecast(POINTS)
    # La fecha/hora local viene de la propia API (current.time), no del reloj de la máquina.
    local_time = forecast[0]["current"]["time"]  # "YYYY-MM-DDTHH:MM"
    local_dt = datetime.fromisoformat(local_time)
    clim = climatology(POINTS, local_dt.date())

    out_points = []
    for p, f in zip(POINTS, forecast):
        c = f["current"]
        mean = clim[p["id"]]["by_hour"][local_dt.hour]
        idx = heat_risk_index(c["apparent_temperature"], c["relative_humidity_2m"], c["uv_index"])
        d = f["daily"]
        out_points.append({
            **p,
            "temp": c["temperature_2m"],
            "apparent": c["apparent_temperature"],
            "humidity": c["relative_humidity_2m"],
            "uv": c["uv_index"],
            "elevation": f.get("elevation"),
            "clim_mean": mean,
            "anomaly": anomaly(c["temperature_2m"], mean),
            "risk_index": idx,
            "risk_level": risk_level(idx),
            "forecast": [
                {"date": dt, "tmax": tx, "tmin": tn, "uv_max": uv, "apparent_max": ax}
                for dt, tx, tn, uv, ax in zip(
                    d["time"], d["temperature_2m_max"], d["temperature_2m_min"],
                    d["uv_index_max"], d["apparent_temperature_max"])
            ],
        })
    return {
        "schema_version": SCHEMA_VERSION,
        "updated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "observed_at_local": local_time,
        "stale": False,
        "climatology": {"years": "últimos 10 años completos", "window_days": "±3", "source": "Open-Meteo Archive (ERA5)"},
        "points": out_points,
    }


def main() -> int:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    try:
        data = build()
    except Exception as exc:  # cualquier fallo -> conservar último dato válido
        print(f"ERROR: {exc}", file=sys.stderr)
        if LATEST.exists():
            old = json.loads(LATEST.read_text(encoding="utf-8"))
            old["stale"] = True
            old["stale_reason"] = str(exc)[:200]
            LATEST.write_text(json.dumps(old, ensure_ascii=False, indent=1), encoding="utf-8")
            print("Se conserva el último dato válido marcado como desactualizado.")
            return 0
        return 1
    LATEST.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
    write_history(POINTS, datetime.fromisoformat(data["observed_at_local"]).date())
    print(f"OK: {len(data['points'])} puntos, observado {data['observed_at_local']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
