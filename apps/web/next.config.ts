import { config } from 'dotenv';
import type { NextConfig } from 'next';
import { resolve } from 'node:path';

// The workspace keeps shared development configuration at its root, outside the Next app root.
config({ path: resolve(__dirname, '../..', '.env'), quiet: true });

const nextConfig: NextConfig = {};

export default nextConfig;
