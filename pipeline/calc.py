"""Cálculos puros: anomalía e índice de riesgo por calor."""
from __future__ import annotations

# Pesos del índice (suman 1.0). Justificación en el README.
W_APPARENT = 0.60
W_UV = 0.25
W_HUMIDITY = 0.15

# Rango lineal de cada componente -> 0..100
APPARENT_MIN, APPARENT_MAX = 22.0, 42.0  # °C de sensación térmica
UV_MAX = 11.0
HUM_MIN, HUM_MAX = 40.0, 90.0  # % HR
HUM_HEAT_MIN, HUM_HEAT_MAX = 24.0, 32.0  # la humedad solo agrava si hace calor

LEVELS = [(25.0, "bajo"), (50.0, "moderado"), (75.0, "alto")]  # >=75 -> extremo


def _scale(x: float, lo: float, hi: float) -> float:
    return min(1.0, max(0.0, (x - lo) / (hi - lo)))


def anomaly(current: float, climatology_mean: float) -> float:
    return round(current - climatology_mean, 1)


def heat_risk_index(apparent: float, humidity: float, uv: float) -> float:
    heat_gate = _scale(apparent, HUM_HEAT_MIN, HUM_HEAT_MAX)
    score = (
        W_APPARENT * _scale(apparent, APPARENT_MIN, APPARENT_MAX)
        + W_UV * _scale(uv, 0.0, UV_MAX)
        + W_HUMIDITY * _scale(humidity, HUM_MIN, HUM_MAX) * heat_gate
    )
    return round(100 * score, 1)


def risk_level(index: float) -> str:
    for upper, name in LEVELS:
        if index < upper:
            return name
    return "extremo"
