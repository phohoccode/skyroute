export const DEFAULT_MAP_STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';
export const DEFAULT_VIETNAM_MAP_CENTER: [number, number] = [108.2772, 16.0544];
export const DEFAULT_VIETNAM_MAP_ZOOM = 5.2;

export function resolveMapStyleUrl(configuredStyleUrl: string | undefined): string {
  const normalizedStyleUrl = configuredStyleUrl?.trim();
  return normalizedStyleUrl === undefined || normalizedStyleUrl.length === 0
    ? DEFAULT_MAP_STYLE_URL
    : normalizedStyleUrl;
}
