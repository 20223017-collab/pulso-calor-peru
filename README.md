# Pulso de Calor Perú

Mapa 3D interactivo con datos públicos en vivo que muestra **qué tan caliente está el Perú ahora comparado con lo normal para esta fecha y hora**. Cada ciudad principal y cada distrito de Lima es una columna cuya altura y color dependen de la *anomalía de calor*, más un índice propio de riesgo por calor.

**Demo en vivo: https://20223017-collab.github.io/pulso-calor-peru/**

![Captura de la aplicación](docs/captura.png)

> Sitio 100 % estático: sin servidor, sin claves de API, sin servicios de pago. Se actualiza solo cada hora con GitHub Actions y se publica en GitHub Pages.

## Qué incluye

- **43 puntos**: 27 ciudades del Perú y 16 distritos de Lima (coordenadas en [`pipeline/points.py`](pipeline/points.py), contrastadas con la API de geocodificación de Open-Meteo con `pipeline/check_coords.py`).
- **Columnas 3D** (deck.gl sobre MapLibre, mapa base libre de CARTO reteñido en azul marino) con halo pulsante, etiquetas y tooltip tipo cristal por punto.
- **HUD** con la anomalía media nacional, tendencia de 30 días (sparkline), estadísticas y leyenda.
- **Ranking** de las 10 zonas más anómalas (clic para volar al punto).
- **Repetición de 30 días** con deslizador y botón de reproducir.
- Interfaz en español, tema oscuro, responsive, colores aptos para daltonismo.

## De dónde salen los datos

| Dato | Fuente | Uso |
|---|---|---|
| Temperatura, sensación térmica, humedad, UV actuales y pronóstico de 7 días | [Open-Meteo Forecast API](https://open-meteo.com/en/docs) | Estado actual y últimos 30 días |
| Climatología histórica (ERA5) | [Open-Meteo Archive API](https://open-meteo.com/en/docs/historical-weather-api) | Valor "normal" de la fecha |

Todas son gratuitas y sin clave. Open-Meteo es de uso no comercial; este proyecto es un portafolio sin fines de lucro. Si una API falla, el pipeline **conserva el último `latest.json` válido** y lo marca `stale: true`; la web muestra el aviso «Dato desactualizado» con la hora de la última actualización válida.

Las capas opcionales (NASA FIRMS, sismos USGS) **no se implementaron** (decisión de alcance: se priorizó que lo principal quedara sólido).

## Cómo se calcula

### Anomalía de calor

```
anomalía = temperatura actual − media histórica de esa misma fecha y hora
```

- **Vista en vivo**: la media es la de *la misma hora del día*, con una ventana de **±3 días** alrededor de hoy, en los **10 últimos años completos** (70 muestras por hora y punto). Comparar con la misma hora evita el sesgo de contrastar una temperatura nocturna con una media diaria.
- **Historial (30 días)**: se compara la *media diaria* del día con la media diaria de la misma ventana ±3 días × 10 años. Por eso las cifras de los días pasados no son directamente comparables con las del modo en vivo.

### Índice de riesgo por calor (0–100)

```
índice = 100 · ( 0,60 · sensación_térmica_norm
               + 0,25 · UV_norm
               + 0,15 · humedad_norm · factor_calor )
```

| Componente | Rango lineal (0 → 1) | Peso | Por qué |
|---|---|---|---|
| Sensación térmica | 22 °C → 42 °C | 0,60 | Ya integra temperatura, humedad y viento: es el mejor indicador único de estrés térmico |
| Índice UV | 0 → 11 | 0,25 | Carga solar real; en la sierra y la costa el UV es el riesgo dominante aunque la temperatura sea moderada |
| Humedad relativa | 40 % → 90 % | 0,15 | Dificulta la pérdida de calor por sudor. Se multiplica por un `factor_calor` (0 a 24 °C de sensación, 1 a 32 °C) para que una noche fría y húmeda no puntúe |

**Niveles** (colores Okabe-Ito, distinguibles con daltonismo): **bajo** < 25 (azul claro `#56B4E9`), **moderado** < 50 (amarillo `#F0E442`), **alto** < 75 (naranja `#E69F00`), **extremo** ≥ 75 (bermellón `#D55E00`).

Los pesos y umbrales son una **decisión propia, razonada pero no clínica**: no sustituyen índices oficiales ni consejos médicos. Se definen en [`pipeline/calc.py`](pipeline/calc.py).

### Limitaciones

- **Resolución**: ERA5 y el modelo de pronóstico tienen celdas de ~10–25 km. Los distritos de Lima casi no se diferencian entre sí; muestran sobre todo diferencias de costa/interior.
- **Reanálisis, no estaciones**: no se contrastó contra estaciones del SENAMHI. En noviembre de 2026 la costa central y norte aparece ~+6 °C sobre lo normal en ERA5; es coherente entre pronóstico y archivo (sesgo medio 0,0 °C en la verificación), pero puede diferir de lo que marcan estaciones locales.
- **Climatología corta**: 10 años no es la normal climática de 30 años de la OMM, y puede incluir años de El Niño.
- **El historial** usa la media diaria, no la hora actual (ver arriba).
- El índice de riesgo es simplificado (no considera viento, exposición ni aclimatación).

## Arquitectura

```
pipeline/   Python (pandas, requests): descarga, calcula y escribe los JSON
web/        Sitio estático (deck.gl + MapLibre por CDN, sin build)
  data/latest.json    estado actual de los 43 puntos
  data/history.json   últimos 30 días (anomalía y riesgo diarios)
.github/workflows/update.yml   cron horario + despliegue a Pages
```

Las peticiones a Open-Meteo se agrupan en lotes de 10 ubicaciones, con reintentos y espera exponencial ante errores 429/5xx. La climatología se guarda en `pipeline/cache/` por día, de modo que las ejecuciones horarias solo piden el pronóstico.

## Correr en local

```bash
pip install -r requirements-dev.txt
python pipeline/run.py          # genera web/data/latest.json y history.json (la primera vez tarda ~1-2 min)
python pipeline/top.py          # tabla con los 10 puntos más anómalos, para validar
pytest -q pipeline              # pruebas
cd web && python -m http.server 8000   # abrir http://localhost:8000
```

Parámetros útiles: `?frame=10` abre el mapa en un día concreto del historial (0 = hace 30 días); `?nopulse` desactiva la animación de los halos.

## Publicar en GitHub Pages

1. Sube el repositorio a GitHub (rama `main`).
2. En **Settings → Pages**, elige *Source: GitHub Actions*.
3. En **Actions**, ejecuta «Actualizar datos y desplegar» una vez (`Run workflow`). Desde ahí corre cada hora.

El workflow ejecuta las pruebas, corre el pipeline, hace commit de los JSON si cambiaron y despliega la carpeta `web/`.

## Pruebas y calidad

`pytest -q pipeline` (20 pruebas): fórmula de anomalía, límites/pesos/monotonía del índice, umbrales de nivel, cálculo y caché de la climatología con la API simulada, conservación del último dato como `stale` si la API falla, validez de los puntos y coherencia del `latest.json`.

Frontend: estados de carga y de error (con botón *Reintentar*), aviso de dato desactualizado, refresco silencioso cada 10 min, respeto de `prefers-reduced-motion`, enlace de salto, etiquetas ARIA, ranking operable con teclado, contraste ≥ 4,5:1 en textos y paletas aptas para daltonismo.

## Decisiones de diseño

- **Sitio estático + JSON versionado** en lugar de un backend: es gratis, simple y los datos quedan en el historial de git.
- **CDN sin paso de build** (`unpkg`): menos herramientas; a cambio, depende de que el CDN esté disponible.
- **Columnas en dos capas** (ciudades gruesas, distritos finos): `ColumnLayer` solo admite un radio por capa.
- **Altura = solo anomalía positiva** (con un mínimo visible): una columna negativa sería confusa en 3D; el color azul sigue mostrando los valores bajo lo normal.
- **Ranking por anomalía descendente** (las más calientes), no por valor absoluto.
- **Hora local de Lima** (UTC−5, todo el Perú) tomada de la respuesta de la API, no del reloj de la máquina.
- **Capas FIRMS/USGS omitidas**: alcance opcional, se priorizó la calidad del núcleo.
- **Estilo visual** inspirado en el shot de Dribbble «Global Optical Backbone» (fondo azul marino, HUD sin cajas, brillo): interfaz en azul frío y datos en naranja cálido para que el calor destaque. No usa globo 3D: MapLibre 4 no lo soporta y el foco es Perú.
- **Sin GIF**: la captura se generó con un navegador headless; la repetición se puede ver en vivo con el deslizador.

## Licencia y créditos

Datos: [Open-Meteo](https://open-meteo.com) (CC BY 4.0, con datos ERA5 de Copernicus/ECMWF). Mapa base: © OpenStreetMap contributors © CARTO.
