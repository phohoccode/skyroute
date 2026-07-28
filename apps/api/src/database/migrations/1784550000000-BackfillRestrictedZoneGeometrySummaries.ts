import type { MigrationInterface, QueryRunner } from 'typeorm';

type Position = readonly [number, number];
type Ring = readonly Position[];
type Polygon = readonly Ring[];
type DatabaseRow = Readonly<{
  geometry_geojson: unknown;
  geometry_hash: string;
  id: string | number;
}>;

function parseGeometry(value: unknown): Record<string, unknown> {
  const parsed = typeof value === 'string' ? (JSON.parse(value) as unknown) : value;
  if (typeof parsed !== 'object' || parsed === null)
    throw new Error('Restricted zone geometry is not a GeoJSON object.');
  return parsed as Record<string, unknown>;
}

function position(value: unknown): Position {
  if (
    !Array.isArray(value) ||
    value.length !== 2 ||
    typeof value[0] !== 'number' ||
    typeof value[1] !== 'number' ||
    !Number.isFinite(value[0]) ||
    !Number.isFinite(value[1])
  )
    throw new Error('Restricted zone geometry contains an invalid position.');
  return [value[0], value[1]];
}

function ring(value: unknown): Ring {
  if (!Array.isArray(value) || value.length < 4)
    throw new Error('Restricted zone geometry contains an invalid ring.');
  return value.map(position);
}

function polygon(value: unknown): Polygon {
  if (!Array.isArray(value) || value.length === 0)
    throw new Error('Restricted zone geometry contains an invalid polygon.');
  return value.map(ring);
}

function polygons(value: unknown): readonly Polygon[] {
  const geometry = parseGeometry(value);
  if (geometry.type !== 'Polygon' && geometry.type !== 'MultiPolygon')
    throw new Error('Restricted zone geometry type is unsupported.');
  const values = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  if (!Array.isArray(values) || values.length === 0)
    throw new Error('Restricted zone geometry does not contain polygons.');
  return values.map(polygon);
}

function signedArea(value: Ring): number {
  let sum = 0;
  for (let index = 0; index < value.length - 1; index += 1) {
    const current = value[index];
    const next = value[index + 1];
    sum += current[0] * next[1] - next[0] * current[1];
  }
  return sum / 2;
}

function areaSquareMeters(value: Ring): number {
  const metersPerDegree = 111_319.49079327358;
  const meanLatitude =
    value.slice(0, -1).reduce((sum, point) => sum + point[1], 0) / (value.length - 1);
  return (
    Math.abs(signedArea(value)) * metersPerDegree ** 2 * Math.cos((meanLatitude * Math.PI) / 180)
  );
}

function geometrySummary(row: DatabaseRow): Record<string, unknown> {
  const values = polygons(row.geometry_geojson);
  const points = values.flat(2);
  const bbox: readonly [number, number, number, number] = [
    Math.min(...points.map((point) => point[0])),
    Math.min(...points.map((point) => point[1])),
    Math.max(...points.map((point) => point[0])),
    Math.max(...points.map((point) => point[1])),
  ];
  let area = 0;
  for (const value of values) {
    area += areaSquareMeters(value[0]);
    for (const hole of value.slice(1)) area -= areaSquareMeters(hole);
  }
  return {
    areaSquareMeters: Number(Math.max(0, area).toFixed(2)),
    bbox,
    centroid: [
      Number(((bbox[0] + bbox[2]) / 2).toFixed(7)),
      Number(((bbox[1] + bbox[3]) / 2).toFixed(7)),
    ],
    geometryHash: row.geometry_hash,
    polygonCount: values.length,
    ringCount: values.reduce((count, value) => count + value.length, 0),
    srid: 4326,
    type: 'MultiPolygon',
    validatorVersion: 'm12-v1',
    vertexCount: points.length,
  };
}

export class BackfillRestrictedZoneGeometrySummaries1784550000000 implements MigrationInterface {
  public name = 'BackfillRestrictedZoneGeometrySummaries1784550000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const rows = (await queryRunner.query(
      [
        'SELECT `id`, `geometry_hash`, ST_AsGeoJSON(`geometry`, 7, 0) AS `geometry_geojson`',
        'FROM `restricted_zones`',
        "WHERE JSON_EXTRACT(`geometry_summary`, '$.bbox') IS NULL",
        "OR JSON_EXTRACT(`geometry_summary`, '$.polygonCount') IS NULL",
      ].join(' '),
    )) as unknown as readonly DatabaseRow[];

    for (const row of rows) {
      await queryRunner.query(
        'UPDATE `restricted_zones` SET `geometry_summary` = ? WHERE `id` = ?',
        [JSON.stringify(geometrySummary(row)), row.id],
      );
    }
  }

  public async down(): Promise<void> {
    // Restoring incomplete legacy summaries would reintroduce a production read failure.
  }
}
