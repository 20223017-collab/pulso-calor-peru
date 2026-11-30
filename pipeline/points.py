"""Puntos geográficos monitoreados (ciudades del Perú y distritos de Lima)."""
from __future__ import annotations

from typing import TypedDict


class Point(TypedDict):
    id: str
    name: str
    kind: str  # "city" | "district"
    lat: float
    lon: float


def _p(id: str, name: str, kind: str, lat: float, lon: float) -> Point:
    return {"id": id, "name": name, "kind": kind, "lat": lat, "lon": lon}


CITIES: list[Point] = [
    _p("lima", "Lima", "city", -12.0464, -77.0428),
    _p("arequipa", "Arequipa", "city", -16.4090, -71.5375),
    _p("trujillo", "Trujillo", "city", -8.1116, -79.0288),
    _p("chiclayo", "Chiclayo", "city", -6.7714, -79.8409),
    _p("piura", "Piura", "city", -5.1945, -80.6328),
    _p("iquitos", "Iquitos", "city", -3.7491, -73.2538),
    _p("pucallpa", "Pucallpa", "city", -8.3791, -74.5539),
    _p("cusco", "Cusco", "city", -13.5320, -71.9675),
    _p("puno", "Puno", "city", -15.8402, -70.0219),
    _p("huancayo", "Huancayo", "city", -12.0651, -75.2049),
    _p("tacna", "Tacna", "city", -18.0066, -70.2463),
    _p("ica", "Ica", "city", -14.0678, -75.7286),
    _p("tarapoto", "Tarapoto", "city", -6.4890, -76.3730),
    _p("cajamarca", "Cajamarca", "city", -7.1638, -78.5003),
    _p("ayacucho", "Ayacucho", "city", -13.1588, -74.2239),
    _p("huaraz", "Huaraz", "city", -9.5278, -77.5278),
    _p("tumbes", "Tumbes", "city", -3.5669, -80.4515),
    _p("puerto-maldonado", "Puerto Maldonado", "city", -12.5933, -69.1891),
    _p("chimbote", "Chimbote", "city", -9.0745, -78.5936),
    _p("huanuco", "Huánuco", "city", -9.9306, -76.2422),
    _p("moquegua", "Moquegua", "city", -17.1934, -70.9357),
    _p("juliaca", "Juliaca", "city", -15.4997, -70.1333),
    _p("abancay", "Abancay", "city", -13.6339, -72.8814),
    _p("moyobamba", "Moyobamba", "city", -6.0342, -76.9714),
    _p("chachapoyas", "Chachapoyas", "city", -6.2317, -77.8690),
    _p("huancavelica", "Huancavelica", "city", -12.7867, -74.9764),
    _p("cerro-de-pasco", "Cerro de Pasco", "city", -10.6864, -76.2623),
]

LIMA_DISTRICTS: list[Point] = [
    _p("miraflores", "Miraflores", "district", -12.1219, -77.0297),
    _p("san-isidro", "San Isidro", "district", -12.0977, -77.0365),
    _p("surco", "Santiago de Surco", "district", -12.1450, -76.9930),
    _p("la-molina", "La Molina", "district", -12.0800, -76.9050),
    _p("ate", "Ate", "district", -12.0258, -76.9190),
    _p("sjl", "San Juan de Lurigancho", "district", -11.9770, -77.0080),
    _p("ves", "Villa El Salvador", "district", -12.2130, -76.9330),
    _p("callao", "Callao", "district", -12.0566, -77.1181),
    _p("comas", "Comas", "district", -11.9370, -77.0500),
    _p("independencia", "Independencia", "district", -11.9930, -77.0540),
    _p("chorrillos", "Chorrillos", "district", -12.1690, -77.0170),
    _p("san-borja", "San Borja", "district", -12.1000, -77.0010),
    _p("lince", "Lince", "district", -12.0840, -77.0360),
    _p("rimac", "Rímac", "district", -12.0290, -77.0430),
    _p("carabayllo", "Carabayllo", "district", -11.8550, -77.0330),
    _p("pachacamac", "Pachacámac", "district", -12.2310, -76.8590),
]

POINTS: list[Point] = CITIES + LIMA_DISTRICTS
