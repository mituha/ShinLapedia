import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import matter from 'gray-matter';
import YAML from 'yaml';
import {
  entryFrontmatterSchema,
  normalizeEntryId,
  type EntryFrontmatter,
} from '../../../schema/entry.js';
import { extractReferences } from '../../../schema/links.js';
import { wikiConfigSchema, type WikiConfig } from '../../../schema/wiki.js';

export interface RawWikiEntry {
  frontmatter: EntryFrontmatter;
  body: string;
}

export interface EntryRef {
  id: string;
  lemma: string;
  reading: string;
  category: EntryFrontmatter['category'];
}

export interface WikiEntry extends RawWikiEntry {
  backlinks: EntryRef[];
  prevEntry: EntryRef | null;
  nextEntry: EntryRef | null;
}

export interface MissingLinkStat {
  target: string;
  referencedBy: EntryRef[];
}

export interface WikiSiteData {
  wiki: WikiConfig;
  entries: WikiEntry[];
  publishedIds: Set<string>;
  missingLinks: MissingLinkStat[];
}

function toEntryRef(entry: RawWikiEntry): EntryRef {
  return {
    id: entry.frontmatter.id,
    lemma: entry.frontmatter.lemma,
    reading: entry.frontmatter.reading,
    category: entry.frontmatter.category,
  };
}

/**
 * 読み（未設定時は見出し語）で日本語照合ソートするキー
 */
function sortKey(entry: RawWikiEntry): string {
  return (entry.frontmatter.reading || entry.frontmatter.lemma).normalize('NFC');
}

/**
 * 読み込んだ記事配列から公開記事・被リンク・前後記事・未作成リンク集計を構築する（純粋関数）
 */
export function buildWikiIndex(wiki: WikiConfig, rawEntries: RawWikiEntry[]): WikiSiteData {
  // status === 'published' のみ公開対象（draft は完全除外）
  const published = rawEntries
    .filter((e) => e.frontmatter.status === 'published')
    .sort((a, b) => sortKey(a).localeCompare(sortKey(b), 'ja'));

  const publishedIds = new Set(published.map((e) => e.frontmatter.id));
  const backlinkMap = new Map<string, EntryRef[]>();
  const missingMap = new Map<string, EntryRef[]>();

  for (const e of published) {
    backlinkMap.set(e.frontmatter.id, []);
  }

  for (const e of published) {
    const refs = extractReferences(e.body);
    const uniqueTargets = new Set<string>([
      ...refs.links.map((l) => l.target),
      ...e.frontmatter.synonyms.map((s) => normalizeEntryId(s)),
      ...e.frontmatter.antonyms.map((a) => normalizeEntryId(a)),
    ]);
    uniqueTargets.delete(e.frontmatter.id);

    const selfRef = toEntryRef(e);
    for (const target of uniqueTargets) {
      if (publishedIds.has(target)) {
        backlinkMap.get(target)?.push(selfRef);
      } else {
        const list = missingMap.get(target) ?? [];
        list.push(selfRef);
        missingMap.set(target, list);
      }
    }
  }

  const entries: WikiEntry[] = published.map((e, idx) => ({
    ...e,
    backlinks: backlinkMap.get(e.frontmatter.id) ?? [],
    prevEntry: idx > 0 ? toEntryRef(published[idx - 1]) : null,
    nextEntry: idx < published.length - 1 ? toEntryRef(published[idx + 1]) : null,
  }));

  const missingLinks: MissingLinkStat[] = [...missingMap.entries()]
    .map(([target, referencedBy]) => ({ target, referencedBy }))
    .sort((a, b) => b.referencedBy.length - a.referencedBy.length || a.target.localeCompare(b.target, 'ja'));

  return {
    wiki,
    entries,
    publishedIds,
    missingLinks,
  };
}

let cachedData: Promise<WikiSiteData> | null = null;

/**
 * リポジトリルートの content/ を読み込み、WikiSiteData を返す（ビルド中キャッシュあり）
 */
export function loadWikiData(repoRoot?: string): Promise<WikiSiteData> {
  if (!repoRoot && cachedData) {
    return cachedData;
  }

  const loader = (async () => {
    const resolvedRoot =
      repoRoot ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
    const wikiPath = path.join(resolvedRoot, 'content', 'wiki.yaml');
    const entriesDir = path.join(resolvedRoot, 'content', 'entries');

    const wikiRaw = await fs.readFile(wikiPath, 'utf-8');
    const wiki = wikiConfigSchema.parse(YAML.parse(wikiRaw));

    const files = (await fs.readdir(entriesDir))
      .filter((f) => f.toLowerCase().endsWith('.md'))
      .sort((a, b) => a.localeCompare(b, 'ja'));

    const rawEntries: RawWikiEntry[] = [];
    for (const fileName of files) {
      const raw = await fs.readFile(path.join(entriesDir, fileName), 'utf-8');
      const parsed = matter(raw);
      const frontmatter = entryFrontmatterSchema.parse(parsed.data);
      rawEntries.push({
        frontmatter,
        body: parsed.content.trim(),
      });
    }

    return buildWikiIndex(wiki, rawEntries);
  })();

  if (!repoRoot) {
    cachedData = loader;
  }
  return loader;
}
