import type { HttpRequest } from '@api/common/http/http.types';

import type { AuthenticatedPrincipal } from './authenticated-principal';

export type AuthenticatedRequest = HttpRequest & {
  principal?: AuthenticatedPrincipal;
};
