import { existsSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import matter from 'gray-matter';
import YAML from 'yaml';
import {
  entryFrontmatterSchema,
  FORBIDDEN_ID_CHARS_REGEX,
  getEntrySources,
  getPrimaryReading,
  isAiSource,
  normalizeEntryId,
  type EntryFrontmatter,
} from '../../../schema/entry.js';
import { extractReferences } from '../../../schema/links.js';
import { wikiConfigSchema, type WikiConfig } from '../../../schema/wiki.js';
import { normalizeEntryWorlds, type WorldId } from '../../../schema/world.js';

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

export interface ResolvedWorkSource {
  workEntry: EntryRef | null;
  url?: string;
  label: string;
  title?: string;
  author?: string;
  year?: string;
}

/**
 * 表示用 URL 文字列のパーセントエンコード部分を安全にデコードする（Issue #438）
 * - 連続する %XX シーケンス単位で decodeURI を試行し、不正な列が含まれても例外を投げず元文字列を維持する
 */
function safeDecodeDisplayUri(value: string): string {
  return value.replace(/(?:%[0-9A-Fa-f]{2})+/g, (seq) => {
    try {
      return decodeURI(seq);
    } catch {
      return seq;
    }
  });
}

/**
 * 出典 URL を表示用の「ドメイン＋パス」形式へ整形する（プロトコル除去・末尾スラッシュ整理・日本語デコード）
 * - リンク先（href）には元のエンコード済み URL をそのまま使い、表示文字列のみを可読化する
 */
export function formatSourceDisplayUrl(url: string): string {
  const trimmed = url.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    const pathname = parsed.pathname === '/' ? '' : parsed.pathname.replace(/\/+$/, '');
    return safeDecodeDisplayUri(`${parsed.host}${pathname}${parsed.search}${parsed.hash}`);
  } catch {
    return safeDecodeDisplayUri(trimmed.replace(/^https?:\/\//i, '').replace(/\/+$/, ''));
  }
}

export interface WikiEntry extends RawWikiEntry {
  backlinks: EntryRef[];
  resolvedWorks: ResolvedWorkSource[];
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
  worldEntryMap: Map<WorldId, EntryRef>;
}

function toEntryRef(entry: RawWikiEntry): EntryRef {
  return {
    id: entry.frontmatter.id,
    lemma: entry.frontmatter.lemma,
    reading: getPrimaryReading(entry.frontmatter, entry.body),
    category: entry.frontmatter.category,
  };
}

/**
 * 代表読み（未設定時は見出し語）で日本語照合ソートするキー
 */
function sortKey(entry: RawWikiEntry): string {
  return (getPrimaryReading(entry.frontmatter, entry.body) || entry.frontmatter.lemma).normalize('NFC');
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
  const refById = new Map<string, EntryRef>(published.map((e) => [e.frontmatter.id, toEntryRef(e)]));
  const backlinkMap = new Map<string, EntryRef[]>();
  const missingMap = new Map<string, EntryRef[]>();

  // category === '作品' の記事から repo -> 作品ページ・カクヨム URL マップを構築
  // category === '世界観' の記事から world -> 世界観記事マップを構築
  const repoToWork = new Map<string, { workEntry: EntryRef; url?: string }>();
  const workUrlById = new Map<string, string>();
  const worldEntryMap = new Map<WorldId, EntryRef>();
  for (const e of published) {
    backlinkMap.set(e.frontmatter.id, []);
    if (e.frontmatter.category === '世界観') {
      const worlds = normalizeEntryWorlds(e.frontmatter.world);
      if (worlds.length > 0 && !worldEntryMap.has(worlds[0])) {
        worldEntryMap.set(worlds[0], toEntryRef(e));
      }
    }
    if (e.frontmatter.category === '作品') {
      const workRef = toEntryRef(e);
      for (const src of getEntrySources(e.frontmatter)) {
        if (!isAiSource(src)) {
          if (src.url) {
            workUrlById.set(e.frontmatter.id, src.url);
          }
          if (src.repo) {
            repoToWork.set(src.repo, { workEntry: workRef, url: src.url });
          }
        }
      }
    }
  }

  const resolvedWorksMap = new Map<string, ResolvedWorkSource[]>();

  for (const e of published) {
    const refs = extractReferences(e.body);
    const uniqueTargets = new Set<string>([
      ...refs.links.map((l) => l.target),
      ...e.frontmatter.synonyms.map((s) => normalizeEntryId(s)),
      ...e.frontmatter.antonyms.map((a) => normalizeEntryId(a)),
    ]);

    // 記事の出典を作品ページ・カクヨム URL へ解決（Private リポジトリ名・内部パスは非露出）
    const resolvedWorks: ResolvedWorkSource[] = [];
    const seenWorkKeys = new Set<string>();
    for (const src of getEntrySources(e.frontmatter)) {
      if (isAiSource(src)) continue;
      let workEntry: EntryRef | null = null;
      let url: string | undefined = src.url;

      if (src.work) {
        const workId = normalizeEntryId(src.work);
        workEntry = refById.get(workId) ?? null;
        if (!url && workEntry) {
          url = workUrlById.get(workEntry.id);
        }
      } else if (src.repo && repoToWork.has(src.repo)) {
        const mapped = repoToWork.get(src.repo)!;
        // 作品ページ自身への自己出典ループは除外
        if (mapped.workEntry.id !== e.frontmatter.id) {
          workEntry = mapped.workEntry;
        }
        if (!url) {
          url = mapped.url;
        }
      }

      if (workEntry) {
        uniqueTargets.add(workEntry.id);
      }

      const rawWork = src.work?.trim();
      const hasBiblio = Boolean(src.title || src.author || src.year);
      if (workEntry || url || hasBiblio || rawWork) {
        const key = `${workEntry?.id ?? ''}|${src.title ?? ''}|${src.author ?? ''}|${src.year ?? ''}|${rawWork ?? ''}|${url ?? ''}`;
        if (!seenWorkKeys.has(key)) {
          seenWorkKeys.add(key);
          let label: string;
          if (workEntry) {
            label = workEntry.lemma;
          } else if (hasBiblio) {
            const parts: string[] = [];
            if (src.author) parts.push(src.author);
            if (src.title) parts.push(`『${src.title}』`);
            const joined = parts.join(' ');
            label = src.year ? `${joined}（${src.year}）` : joined;
          } else if (rawWork) {
            label = rawWork;
          } else if (url && url.includes('kakuyomu.jp')) {
            label = 'カクヨム公開作品';
          } else {
            label = '参考文献';
          }
          resolvedWorks.push({
            workEntry,
            url,
            label,
            ...(src.title ? { title: src.title } : {}),
            ...(src.author ? { author: src.author } : {}),
            ...(src.year ? { year: src.year } : {}),
          });
        }
      }
    }
    resolvedWorksMap.set(e.frontmatter.id, resolvedWorks);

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
    resolvedWorks: resolvedWorksMap.get(e.frontmatter.id) ?? [],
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
    worldEntryMap,
  };
}

export interface SynonymRedirect {
  synonymSlug: string;
  targetId: string;
  targetLemma: string;
}

/**
 * 公開記事の synonyms から、既存記事 ID と衝突せず URL 安全なリダイレクト一覧を収集する
 */
export function collectSynonymRedirects(
  entries: Pick<WikiEntry, 'frontmatter'>[],
  publishedIds: ReadonlySet<string>,
): SynonymRedirect[] {
  const occupiedLower = new Set<string>();
  for (const id of publishedIds) {
    occupiedLower.add(id.normalize('NFC').toLowerCase());
  }

  const redirects: SynonymRedirect[] = [];
  for (const entry of entries) {
    const targetId = entry.frontmatter.id;
    const targetLemma = entry.frontmatter.lemma;
    for (const rawSyn of entry.frontmatter.synonyms) {
      const syn = rawSyn.normalize('NFC').trim();
      if (!syn) continue;
      if (FORBIDDEN_ID_CHARS_REGEX.test(syn)) continue;
      if (syn === '.' || syn === '..') continue;
      const lower = syn.toLowerCase();
      if (occupiedLower.has(lower)) continue;
      occupiedLower.add(lower);
      redirects.push({
        synonymSlug: syn,
        targetId,
        targetLemma,
      });
    }
  }

  return redirects;
}

let cachedData: Promise<WikiSiteData> | null = null;

/**
 * 実行ディレクトリおよびビルド時チャンク出力先（Astro 7 の dist/.prerender/chunks 等）に依存せず、
 * content/wiki.yaml の存在確認によってリポジトリルートを解決する
 */
function resolveRepoRoot(): string {
  const currentDir = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    process.cwd(),
    path.resolve(process.cwd(), '..'),
    path.resolve(currentDir, '..', '..', '..'),
    path.resolve(currentDir, '..', '..', '..', '..'),
    path.resolve(currentDir, '..', '..', '..', '..', '..'),
  ];
  for (const dir of candidates) {
    if (existsSync(path.join(dir, 'content', 'wiki.yaml'))) {
      return dir;
    }
  }
  return path.resolve(process.cwd(), '..');
}

/**
 * リポジトリルートの content/ を読み込み、WikiSiteData を返す（ビルド中キャッシュあり）
 */
export function loadWikiData(repoRoot?: string): Promise<WikiSiteData> {
  if (!repoRoot && cachedData) {
    return cachedData;
  }

  const loader = (async () => {
    const resolvedRoot = repoRoot ?? resolveRepoRoot();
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
