"""Verifica las coordenadas contra la API de geocodificación de Open-Meteo (herramienta manual)."""
import math
import requests
from points import POINTS

def km(a, b, c, d):
    p = math.pi / 180
    x = math.sin((c - a) * p / 2) ** 2 + math.cos(a * p) * math.cos(c * p) * math.sin((d - b) * p / 2) ** 2
    return 12742 * math.asin(math.sqrt(x))

for pt in POINTS:
    r = requests.get("https://geocoding-api.open-meteo.com/v1/search",
                     params={"name": pt["name"], "count": 10, "country_code": "PE", "language": "es"}, timeout=30).json()
    res = r.get("results") or []
    best = min(res, key=lambda x: km(pt["lat"], pt["lon"], x["latitude"], x["longitude"]), default=None)
    if best is None:
        print(f"?? {pt['name']}: sin resultado")
        continue
    d = km(pt["lat"], pt["lon"], best["latitude"], best["longitude"])
    print(f"{'OK ' if d < 8 else 'REVISAR'} {pt['name']:26s} {d:5.1f} km -> {best['name']} ({best.get('admin1')})")
