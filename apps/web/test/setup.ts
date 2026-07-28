import '@testing-library/jest-dom/vitest';

import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';

vi.mock('nextjs-toploader/app', async () => {
  const { useRouter } = await import('next/navigation');
  return { useRouter };
});

afterEach(() => {
  cleanup();
});
