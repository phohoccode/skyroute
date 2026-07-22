import type { UiErrorCategory } from './types';

type SafeClientErrorMetadata = Readonly<{
  category: UiErrorCategory;
  path: string;
  referenceId: string | null;
  status?: number | null;
}>;

export function logClientError(metadata: SafeClientErrorMetadata): void {
  console.error('[SKYROUTE_CLIENT_ERROR]', metadata);
}
