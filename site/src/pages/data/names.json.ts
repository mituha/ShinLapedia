import type { APIRoute } from 'astro';
import { loadNameDataset } from '../../lib/name-data.js';

export const GET: APIRoute = async () => {
  const dataset = await loadNameDataset();

  return new Response(JSON.stringify(dataset), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
    },
  });
};
