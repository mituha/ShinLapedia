import { defineConfig } from 'astro/config';
import react from '@astrojs/react';

export default defineConfig({
  site: 'https://mituha.github.io',
  base: '/shinlapedia/',
  output: 'static',
  integrations: [react()],
});
