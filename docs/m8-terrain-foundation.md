# M8 Terrain Foundation

SkyRoute uses the server-side Open-Meteo Elevation API adapter for the MVP foundation. Its Elevation API accepts up to 100 WGS84 latitude/longitude coordinates per request and returns elevation in meters. The documented source is Copernicus DEM 2021 GLO-90 with nominal 90 m resolution and worldwide coverage. Attribution to Open-Meteo and Copernicus is required. Source: https://open-meteo.com/en/docs/elevation-api

Normalized elevations remain in meters and preserve zero, negative, and no-data values distinctly. The provider documentation does not state a vertical datum in this integration, so normalized samples use `PROVIDER_DEFINED`; no value is described as MSL.

Terrain samples are selected only from immutable analysis calculation segments. `terrain-sampling-mvp-v1` uses 250 m requested spacing by default, great-circle interpolation, stable keys, outbound and Return Home coverage, and a deterministic adaptive interval when `TERRAIN_MAX_SAMPLE_POINTS` would otherwise be exceeded. Repeated locations are deduplicated only for provider calls; route occurrences retain separate identities.

This data is not survey-grade or aviation-certified terrain information. M8.4-M8.6 persist immutable occurrence samples, provider coverage metadata, and non-blocking terrain findings in the analysis worker. The worker never fabricates a clearance value when elevation data, Home elevation, or a compatible provider datum is unavailable.

`terrain-clearance-mvp-v1` documents the MVP altitude contract used by the evaluator: existing waypoint altitude is treated as relative to Home. For a sample with compatible terrain data, the service estimates a terrain-referenced planned altitude as `home terrain elevation + interpolated relative route altitude`. It then calculates `planned altitude - terrain elevation`. This is only an approximation based on one provider datum; it is not a measured AGL value, terrain survey, obstacle model, or aircraft performance calculation.

The worker creates non-blocking findings for low estimated clearance, below-surface estimates, terrain elevation changes, incomplete coverage, provider unavailability, and resolution above the configured planning threshold. `GET /analyses/:id/terrain` returns only owner-scoped, ordered terrain output with source metadata, gaps, findings, and disclaimer codes. The planner drawer renders a compact SVG profile with dashed missing-data regions and a keyboard-accessible sample table; it does not create a second map or terrain raster layer.
