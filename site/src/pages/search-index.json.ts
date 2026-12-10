import type { APIRoute } from 'astro';
import { buildSearchDocuments } from '../lib/search.js';
import { loadWikiData } from '../lib/wiki-data.js';

export const GET: APIRoute = async () => {
  const { entries } = await loadWikiData();
  const documents = buildSearchDocuments(entries);

  return new Response(JSON.stringify(documents), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
    },
  });
};
