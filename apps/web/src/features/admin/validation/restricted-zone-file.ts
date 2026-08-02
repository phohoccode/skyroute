import type { AcceptedFileTypes } from '@web/components/ui/file-dropzone';

export const restrictedZoneGeoJsonMaxBytes = 2 * 1_024 * 1_024;

export const restrictedZoneGeoJsonAcceptedFileTypes = {
  'application/geo+json': ['.geojson', '.json'],
  'application/json': ['.geojson', '.json'],
  'text/plain': ['.geojson', '.json'],
} as const satisfies AcceptedFileTypes;
