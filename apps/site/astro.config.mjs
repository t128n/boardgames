import react from '@astrojs/react';
import { defineConfig } from 'astro/config';
import { offline } from './offline/index.mjs';

export default defineConfig({
  site: 'https://t128n.github.io',
  base: '/tabletop',
  trailingSlash: 'always',
  integrations: [react(), offline()],
});
