import { SetMetadata } from '@nestjs/common';

export const ADMIN_READ_ONLY_OPERATION = 'skyroute:adminReadOnlyOperation';

/** Explicitly marks a POST endpoint as compute-only so audit enforcement remains fail closed. */
export const AdminReadOnlyOperation = (): MethodDecorator =>
  SetMetadata(ADMIN_READ_ONLY_OPERATION, true);
