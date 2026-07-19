import { registerAs } from '@nestjs/config';

import { parseApplicationEnvironment } from './environment';

export const passwordHashConfig = registerAs('passwordHash', () => {
  const environment = parseApplicationEnvironment(process.env);

  return {
    rounds: environment.PASSWORD_HASH_ROUNDS,
  };
});
