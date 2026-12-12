import type { APIRoute } from 'astro';
import { buildDailyEntryItems } from '../../lib/daily-entry-builder.js';
import { loadWikiData } from '../../lib/wiki-data.js';

export const GET: APIRoute = async () => {
  const { entries, publishedIds, worldEntryMap } = await loadWikiData();
  const items = buildDailyEntryItems(entries, publishedIds, worldEntryMap);

  return new Response(JSON.stringify(items), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
    },
  });
};
