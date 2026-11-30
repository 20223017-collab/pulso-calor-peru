"""Imprime los 10 puntos más anómalos del latest.json (validación manual)."""
import json
from pathlib import Path

d = json.loads((Path(__file__).resolve().parent.parent / "web/data/latest.json").read_text(encoding="utf-8"))
print("observado:", d["observed_at_local"], "| stale:", d["stale"])
print(f"{'#':>2} {'Punto':24s} {'T°C':>5} {'Sens':>5} {'HR%':>4} {'UV':>4} {'Clim':>5} {'Anom':>5} {'Riesgo':>6} Nivel")
for i, p in enumerate(sorted(d["points"], key=lambda p: -abs(p["anomaly"]))[:10], 1):
    print(f"{i:>2} {p['name']:24s} {p['temp']:5.1f} {p['apparent']:5.1f} {p['humidity']:4d} {p['uv']:4.1f} "
          f"{p['clim_mean']:5.1f} {p['anomaly']:+5.1f} {p['risk_index']:6.1f} {p['risk_level']}")
