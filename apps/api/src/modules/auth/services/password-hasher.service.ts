import { Inject, Injectable } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { compare, hash } from 'bcryptjs';

import { passwordHashConfig } from '@api/config/password-hash.config';

@Injectable()
export class PasswordHasherService {
  public constructor(
    @Inject(passwordHashConfig.KEY)
    private readonly config: ConfigType<typeof passwordHashConfig>,
  ) {}

  public hash(password: string): Promise<string> {
    return hash(password, this.config.rounds);
  }

  public verify(password: string, passwordHash: string): Promise<boolean> {
    return compare(password, passwordHash);
  }
}
