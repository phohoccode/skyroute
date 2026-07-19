import { describe, expect, it } from 'vitest';

import { PasswordHasherService } from '@api/modules/auth/services/password-hasher.service';

describe('PasswordHasherService', () => {
  it('hashes passwords before persistence and verifies the resulting hash', async () => {
    const service = new PasswordHasherService({ rounds: 4 });
    const password = 'Secure Password 123!';

    const passwordHash = await service.hash(password);

    expect(passwordHash).not.toBe(password);
    expect(passwordHash).toMatch(/^\$2[aby]\$04\$/);
    await expect(service.verify(password, passwordHash)).resolves.toBe(true);
    await expect(service.verify('incorrect password', passwordHash)).resolves.toBe(false);
  });
});
