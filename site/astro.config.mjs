import { defineConfig } from 'astro/config';
import react from '@astrojs/react';

export default defineConfig({
  site: 'https://mituha.github.io',
  base: '/ShinLapedia/',
  output: 'static',
  integrations: [react()],
});
