import pytest

from calc import anomaly, heat_risk_index, risk_level


def test_anomaly_signo_y_redondeo():
    assert anomaly(25.04, 18.5) == 6.5
    assert anomaly(15.0, 18.0) == -3.0
    assert anomaly(20.0, 20.0) == 0.0


def test_indice_limites():
    assert heat_risk_index(10, 90, 0) == 0.0
    assert heat_risk_index(45, 100, 15) == 100.0  # se satura en 100


def test_indice_pesos_por_componente():
    # solo sensación (42 °C = tope) con UV 0: 0.60 + humedad a 40 % (0)
    assert heat_risk_index(42, 40, 0) == 60.0
    # solo UV al tope con sensación fría
    assert heat_risk_index(10, 40, 11) == 25.0


def test_humedad_solo_agrava_con_calor():
    frio_humedo = heat_risk_index(20, 95, 0)
    frio_seco = heat_risk_index(20, 30, 0)
    assert frio_humedo == frio_seco == 0.0
    assert heat_risk_index(32, 90, 0) > heat_risk_index(32, 40, 0)


@pytest.mark.parametrize("campo", ["apparent", "uv", "humidity"])
def test_indice_monotono(campo):
    base = dict(apparent=30.0, humidity=60.0, uv=5.0)
    mas = dict(base, **{campo: base[campo] + 3})
    f = lambda d: heat_risk_index(d["apparent"], d["humidity"], d["uv"])
    assert f(mas) >= f(base)


@pytest.mark.parametrize("valor,nivel", [
    (0, "bajo"), (24.9, "bajo"), (25, "moderado"), (49.9, "moderado"),
    (50, "alto"), (74.9, "alto"), (75, "extremo"), (100, "extremo"),
])
def test_niveles(valor, nivel):
    assert risk_level(valor) == nivel
