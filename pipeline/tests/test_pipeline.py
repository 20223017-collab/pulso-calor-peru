import json

import pytest
from datetime import date

import climatology
import run
from points import POINTS


def test_puntos_validos():
    ids = [p["id"] for p in POINTS]
    assert len(ids) == len(set(ids)), "ids duplicados"
    for p in POINTS:
        # caja aproximada del Perú
        assert -18.5 < p["lat"] < -0.0 and -81.5 < p["lon"] < -68.5, p["name"]
        assert p["kind"] in ("city", "district")


def test_climatologia_media_por_hora(tmp_path, monkeypatch):
    monkeypatch.setattr(climatology, "CACHE_DIR", tmp_path)
    pts = [{"id": "a", "lat": 0, "lon": 0}]

    def fake(points, start, end):
        # 7 días; la hora h vale h + 10 siempre
        times = [f"2020-01-0{d}T{h:02d}:00" for d in range(1, 8) for h in range(24)]
        return [{"hourly": {"time": times, "temperature_2m": [h + 10 for _ in range(7) for h in range(24)]}}]

    monkeypatch.setattr(climatology, "fetch_archive_hourly", fake)
    res = climatology.climatology(pts, date(2026, 11, 29))
    assert res["a"]["by_hour"][0] == 10 and res["a"]["by_hour"][23] == 33
    assert res["a"]["n"] == 70  # 7 días × 10 años
    assert (tmp_path / "clim_2026_11-29.json").exists()  # cacheado


def test_fallo_conserva_ultimo_dato_como_stale(tmp_path, monkeypatch):
    latest = tmp_path / "latest.json"
    latest.write_text(json.dumps({"stale": False, "points": [1]}), encoding="utf-8")
    monkeypatch.setattr(run, "DATA_DIR", tmp_path)
    monkeypatch.setattr(run, "LATEST", latest)
    monkeypatch.setattr(run, "build", lambda: (_ for _ in ()).throw(RuntimeError("API caída")))
    assert run.main() == 0
    d = json.loads(latest.read_text(encoding="utf-8"))
    assert d["stale"] is True and "API caída" in d["stale_reason"] and d["points"] == [1]


def test_fallo_sin_dato_previo_devuelve_error(tmp_path, monkeypatch):
    monkeypatch.setattr(run, "DATA_DIR", tmp_path)
    monkeypatch.setattr(run, "LATEST", tmp_path / "latest.json")
    monkeypatch.setattr(run, "build", lambda: (_ for _ in ()).throw(RuntimeError("x")))
    assert run.main() == 1


@pytest.mark.skipif(not run.LATEST.exists(), reason="aún no hay latest.json")
def test_latest_json_actual_es_coherente():
    d = json.loads(run.LATEST.read_text(encoding="utf-8"))
    assert len(d["points"]) == len(POINTS)
    for p in d["points"]:
        assert -5 < p["temp"] < 45 and 0 <= p["risk_index"] <= 100, p["name"]
        assert abs(p["anomaly"]) < 20, p["name"]
