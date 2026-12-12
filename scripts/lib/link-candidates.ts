import { normalizeEntryId } from '../../schema/entry.js';
import { isSpecificWorld, normalizeEntryWorlds, type WorldId } from '../../schema/world.js';
import type { LoadedEntry } from './content-loader.js';

export type LinkTermSource = 'id' | 'lemma' | 'synonym';

export interface LinkCandidateTerm {
  term: string;
  source: LinkTermSource;
}

export interface LinkCandidateOptions {
  /** 検索語の最小文字数（既定: 2） */
  minLength?: number;
  /** 除外する検索語（NFC 正規化済み） */
  excludeTerms?: ReadonlySet<string>;
  /** draft 記事を検索対象・候補に含めるか（既定: false） */
  includeDrafts?: boolean;
  /** 見出し行（# ...）も検出対象に含めるか（既定: false） */
  includeHeadings?: boolean;
  /** 既に対象記事へ 1 回以上リンク済みの記事を除外するか（既定: false） */
  unlinkedOnly?: boolean;
  /** 対象記事と共通の固有世界観（world）を持つ記事のみに絞るか（既定: false） */
  sameWorldOnly?: boolean;
  /** 前後文脈の文字数（片側、既定: 28） */
  contextRadius?: number;
}

export interface LinkCandidateOccurrence {
  /** 本文内の行番号（1 始まり） */
  line: number;
  /** 行内の列位置（1 始まり） */
  column: number;
  /** マッチした検索語 */
  term: string;
  /** 検索語の由来 */
  termSource: LinkTermSource;
  /** 該当語を【...】で囲んだ前後文脈スニペット */
  context: string;
  /** 原文の該当行 */
  lineText: string;
}

export interface EntryLinkCandidate {
  sourceId: string;
  sourceLemma: string;
  sourceFile: string;
  sourceCategory: string;
  sourceWorlds: WorldId[];
  /** その記事内の別箇所で、既に対象記事へリンク済みか */
  alreadyLinkedInEntry: boolean;
  /** 対象記事と共通の固有世界観を持つか */
  sameWorld: boolean;
  occurrences: LinkCandidateOccurrence[];
}

export interface TargetLinkCandidatesResult {
  targetId: string;
  targetLemma: string;
  targetWorlds: WorldId[];
  terms: LinkCandidateTerm[];
  skippedShortTerms: string[];
  candidateEntryCount: number;
  unlinkedEntryCount: number;
  totalOccurrenceCount: number;
  candidates: EntryLinkCandidate[];
}

export interface OutgoingEntryLinkCandidate {
  targetId: string;
  targetLemma: string;
  targetCategory: string;
  targetWorlds: WorldId[];
  /** 対象記事へ既に本文内の別箇所でリンク済みか */
  alreadyLinkedInSource: boolean;
  /** 共通の固有世界観を持つか */
  sameWorld: boolean;
  occurrences: LinkCandidateOccurrence[];
}

export interface OutgoingLinkCandidatesResult {
  sourceId: string;
  sourceLemma: string;
  sourceFile: string;
  sourceWorlds: WorldId[];
  candidateTargetCount: number;
  unlinkedTargetCount: number;
  totalOccurrenceCount: number;
  candidates: OutgoingEntryLinkCandidate[];
}

export interface LinkCandidateRankingItem {
  targetId: string;
  targetLemma: string;
  targetCategory: string;
  targetWorlds: WorldId[];
  candidateEntryCount: number;
  unlinkedEntryCount: number;
  totalOccurrenceCount: number;
  terms: string[];
}

interface MaskedBodyCache {
  rawLines: string[];
  maskedLines: string[];
  linkedTargets: Set<string>;
}

function maskPreservingNewlines(text: string): string {
  return text.replace(/[^\r\n]/g, ' ');
}

/**
 * 本文中の「リンク候補にすべきでない領域」を改行を保った空白でマスクする。
 * - フェンスドコードブロック（novelaidraw 含む）
 * - インラインコード
 * - 埋め込み画像（![[...]] / ![...](...)）
 * - 既存 WikiLink（[[...]]）および Markdown リンク（[...](...)）
 * - URL（http:// / https://）
 * - カクヨム記法ルビの読み部分（《...》。傍点 《《...》》 は保護）
 * - 見出し行（includeHeadings: false のとき）
 */
export function maskNonLinkableRegions(
  body: string,
  options: { includeHeadings?: boolean } = {},
): string {
  let masked = body.replace(/\r\n/g, '\n');

  // 1. フェンスドコードブロック
  masked = masked.replace(
    /(^|\n)(```|~~~)[^\n]*\n[\s\S]*?\n\2(?=\n|$)/g,
    (m) => maskPreservingNewlines(m),
  );
  // 2. インラインコード
  masked = masked.replace(/`[^`\n]+`/g, (m) => ' '.repeat(m.length));
  // 3. 埋め込み画像・既存 WikiLink
  masked = masked.replace(/!?\[\[[^\]]+\]\]/g, (m) => maskPreservingNewlines(m));
  // 4. 既存 Markdown リンク・画像
  masked = masked.replace(/!?\[[^\]\n]*\]\([^)\n]+\)/g, (m) => ' '.repeat(m.length));
  // 5. 生 URL
  masked = masked.replace(/https?:\/\/[^\s)）>」』]+/g, (m) => ' '.repeat(m.length));
  // 6. カクヨム記法ルビの読み部分のみマスク（二重山括弧の傍点 《《...》》 は対象外）
  masked = masked.replace(/(?<!《)《[^《》\n]+》(?!》)/g, (m) => ' '.repeat(m.length));

  // 7. 見出し行
  if (!options.includeHeadings) {
    masked = masked.replace(/^#{1,6}\s+[^\n]*$/gm, (m) => ' '.repeat(m.length));
  }

  return masked;
}

/**
 * 記事の id / lemma / synonyms から検索語リストを収集する（NFC 正規化・重複除去・長い語優先）
 */
export function collectSearchTerms(
  entry: LoadedEntry,
  options: { minLength?: number; excludeTerms?: ReadonlySet<string> } = {},
): { terms: LinkCandidateTerm[]; skippedShortTerms: string[] } {
  const minLength = options.minLength ?? 2;
  const excludeTerms = options.excludeTerms ?? new Set<string>();

  const rawCandidates: LinkCandidateTerm[] = [
    { term: entry.frontmatter.id.normalize('NFC').trim(), source: 'id' },
    { term: entry.frontmatter.lemma.normalize('NFC').trim(), source: 'lemma' },
    ...entry.frontmatter.synonyms.map((s) => ({
      term: s.normalize('NFC').trim(),
      source: 'synonym' as const,
    })),
  ];

  const seen = new Set<string>();
  const terms: LinkCandidateTerm[] = [];
  const skippedShortTerms: string[] = [];

  for (const item of rawCandidates) {
    if (!item.term || seen.has(item.term)) continue;
    seen.add(item.term);

    if (excludeTerms.has(item.term)) continue;
    if ([...item.term].length < minLength) {
      skippedShortTerms.push(item.term);
      continue;
    }
    terms.push(item);
  }

  // 長い語を優先してマッチさせ、短い部分語の重複検出を防ぐ
  terms.sort((a, b) => [...b.term].length - [...a.term].length || a.term.localeCompare(b.term, 'ja'));
  return { terms, skippedShortTerms };
}

function sharesSpecificWorld(worldsA: readonly WorldId[], worldsB: readonly WorldId[]): boolean {
  const specificA = worldsA.filter(isSpecificWorld);
  if (specificA.length === 0) return false;
  const setA = new Set<WorldId>(specificA);
  return worldsB.some((w) => isSpecificWorld(w) && setA.has(w));
}

function buildContextSnippet(
  rawLine: string,
  startIndex: number,
  matchLength: number,
  radius: number,
): string {
  const leftStart = Math.max(0, startIndex - radius);
  const rightEnd = Math.min(rawLine.length, startIndex + matchLength + radius);
  const prefix = leftStart > 0 ? '…' : '';
  const suffix = rightEnd < rawLine.length ? '…' : '';
  const before = rawLine.slice(leftStart, startIndex);
  const matched = rawLine.slice(startIndex, startIndex + matchLength);
  const after = rawLine.slice(startIndex + matchLength, rightEnd);
  return `${prefix}${before}【${matched}】${after}${suffix}`.trim();
}

function prepareMaskedCache(
  entry: LoadedEntry,
  includeHeadings: boolean,
): MaskedBodyCache {
  const normalizedBody = entry.body.replace(/\r\n/g, '\n');
  const maskedBody = maskNonLinkableRegions(normalizedBody, { includeHeadings });
  const linkedTargets = new Set<string>(
    entry.references.links.map((l) => normalizeEntryId(l.target)),
  );
  return {
    rawLines: normalizedBody.split('\n'),
    maskedLines: maskedBody.split('\n'),
    linkedTargets,
  };
}

function findTermsInCachedBody(
  cache: MaskedBodyCache,
  terms: readonly LinkCandidateTerm[],
  contextRadius: number,
): LinkCandidateOccurrence[] {
  if (terms.length === 0) return [];

  const occurrences: LinkCandidateOccurrence[] = [];

  for (let lineIdx = 0; lineIdx < cache.maskedLines.length; lineIdx++) {
    const maskedLine = cache.maskedLines[lineIdx];
    if (!maskedLine.trim()) continue;

    const rawLine = cache.rawLines[lineIdx] ?? maskedLine;
    // 長い語のマッチ範囲を記録し、短い部分語が重複ヒットしないようにする
    const occupiedRanges: Array<[number, number]> = [];
    const lineHits: Array<{ start: number; end: number; term: LinkCandidateTerm }> = [];

    for (const termObj of terms) {
      const { term } = termObj;
      let searchFrom = 0;
      while (searchFrom <= maskedLine.length - term.length) {
        const pos = maskedLine.indexOf(term, searchFrom);
        if (pos === -1) break;
        const end = pos + term.length;
        const overlaps = occupiedRanges.some(([s, e]) => pos < e && end > s);
        if (!overlaps) {
          occupiedRanges.push([pos, end]);
          lineHits.push({ start: pos, end, term: termObj });
        }
        searchFrom = pos + Math.max(1, term.length);
      }
    }

    if (lineHits.length > 0) {
      lineHits.sort((a, b) => a.start - b.start);
      for (const hit of lineHits) {
        occurrences.push({
          line: lineIdx + 1,
          column: hit.start + 1,
          term: hit.term.term,
          termSource: hit.term.source,
          context: buildContextSnippet(
            rawLine,
            hit.start,
            hit.end - hit.start,
            contextRadius,
          ),
          lineText: rawLine,
        });
      }
    }
  }

  return occurrences;
}

/**
 * 指定記事（target）の項目名・類義語に言及している既存記事の未リンク箇所を検出する。
 * （方向: 既存記事 → target）
 */
export function findLinkCandidatesForTarget(
  target: LoadedEntry,
  allEntries: readonly LoadedEntry[],
  options: LinkCandidateOptions = {},
  cacheMap?: Map<string, MaskedBodyCache>,
): TargetLinkCandidatesResult {
  const minLength = options.minLength ?? 2;
  const excludeTerms = options.excludeTerms ?? new Set<string>();
  const includeDrafts = options.includeDrafts ?? false;
  const includeHeadings = options.includeHeadings ?? false;
  const unlinkedOnly = options.unlinkedOnly ?? false;
  const sameWorldOnly = options.sameWorldOnly ?? false;
  const contextRadius = options.contextRadius ?? 28;

  const targetId = target.frontmatter.id;
  const targetWorlds = normalizeEntryWorlds(target.frontmatter.world);
  const { terms, skippedShortTerms } = collectSearchTerms(target, {
    minLength,
    excludeTerms,
  });

  const candidates: EntryLinkCandidate[] = [];
  let unlinkedEntryCount = 0;
  let totalOccurrenceCount = 0;

  if (terms.length > 0) {
    for (const source of allEntries) {
      if (source.frontmatter.id === targetId) continue;
      if (!includeDrafts && source.frontmatter.status !== 'published') continue;

      const sourceWorlds = normalizeEntryWorlds(source.frontmatter.world);
      const sameWorld = sharesSpecificWorld(targetWorlds, sourceWorlds);
      if (sameWorldOnly && !sameWorld) continue;

      let cache = cacheMap?.get(source.frontmatter.id);
      if (!cache) {
        cache = prepareMaskedCache(source, includeHeadings);
        cacheMap?.set(source.frontmatter.id, cache);
      }

      const alreadyLinkedInEntry = cache.linkedTargets.has(normalizeEntryId(targetId));
      if (unlinkedOnly && alreadyLinkedInEntry) continue;

      const occurrences = findTermsInCachedBody(cache, terms, contextRadius);
      if (occurrences.length === 0) continue;

      if (!alreadyLinkedInEntry) {
        unlinkedEntryCount += 1;
      }
      totalOccurrenceCount += occurrences.length;

      candidates.push({
        sourceId: source.frontmatter.id,
        sourceLemma: source.frontmatter.lemma,
        sourceFile: source.fileName,
        sourceCategory: source.frontmatter.category,
        sourceWorlds,
        alreadyLinkedInEntry,
        sameWorld,
        occurrences,
      });
    }
  }

  // 未リンク記事・同一世界観・出現件数が多い順で並べる
  candidates.sort((a, b) => {
    if (a.alreadyLinkedInEntry !== b.alreadyLinkedInEntry) {
      return a.alreadyLinkedInEntry ? 1 : -1;
    }
    if (a.sameWorld !== b.sameWorld) {
      return a.sameWorld ? -1 : 1;
    }
    return (
      b.occurrences.length - a.occurrences.length ||
      a.sourceId.localeCompare(b.sourceId, 'ja')
    );
  });

  return {
    targetId,
    targetLemma: target.frontmatter.lemma,
    targetWorlds,
    terms,
    skippedShortTerms,
    candidateEntryCount: candidates.length,
    unlinkedEntryCount,
    totalOccurrenceCount,
    candidates,
  };
}

/**
 * 逆方向モード: 指定記事（source）自身の本文から、既存公開記事への未リンク言及（リンク付け忘れ候補）を検出する。
 * （方向: source → 既存記事）
 *
 * 全対象記事の検索語を長い語優先で一括照合するため、「迷宮探索許可証」の中に「迷宮」が重複ヒットするノイズを抑止できる。
 */
export function findOutgoingLinkCandidates(
  source: LoadedEntry,
  allEntries: readonly LoadedEntry[],
  options: LinkCandidateOptions = {},
): OutgoingLinkCandidatesResult {
  const minLength = options.minLength ?? 2;
  const excludeTerms = options.excludeTerms ?? new Set<string>();
  const includeDrafts = options.includeDrafts ?? false;
  const includeHeadings = options.includeHeadings ?? false;
  const unlinkedOnly = options.unlinkedOnly ?? false;
  const sameWorldOnly = options.sameWorldOnly ?? false;
  const contextRadius = options.contextRadius ?? 28;

  const sourceId = source.frontmatter.id;
  const sourceWorlds = normalizeEntryWorlds(source.frontmatter.world);
  const cache = prepareMaskedCache(source, includeHeadings);

  interface GlobalTermEntry {
    target: LoadedEntry;
    term: string;
    source: LinkTermSource;
    alreadyLinkedInSource: boolean;
    sameWorld: boolean;
  }

  const globalTerms: GlobalTermEntry[] = [];
  const targetMetaMap = new Map<
    string,
    {
      target: LoadedEntry;
      targetWorlds: WorldId[];
      alreadyLinkedInSource: boolean;
      sameWorld: boolean;
      occurrences: LinkCandidateOccurrence[];
    }
  >();

  for (const target of allEntries) {
    if (target.frontmatter.id === sourceId) continue;
    if (!includeDrafts && target.frontmatter.status !== 'published') continue;

    const targetWorlds = normalizeEntryWorlds(target.frontmatter.world);
    const sameWorld = sharesSpecificWorld(sourceWorlds, targetWorlds);
    if (sameWorldOnly && !sameWorld) continue;

    const alreadyLinkedInSource = cache.linkedTargets.has(
      normalizeEntryId(target.frontmatter.id),
    );
    if (unlinkedOnly && alreadyLinkedInSource) continue;

    const { terms } = collectSearchTerms(target, { minLength, excludeTerms });
    if (terms.length === 0) continue;

    for (const t of terms) {
      globalTerms.push({
        target,
        term: t.term,
        source: t.source,
        alreadyLinkedInSource,
        sameWorld,
      });
    }
  }

  // 長い語を最優先、同長なら id/lemma 優先、さらに同一世界観を優先
  const sourcePriority: Record<LinkTermSource, number> = { id: 0, lemma: 1, synonym: 2 };
  globalTerms.sort((a, b) => {
    const lenDiff = [...b.term].length - [...a.term].length;
    if (lenDiff !== 0) return lenDiff;
    const prioDiff = sourcePriority[a.source] - sourcePriority[b.source];
    if (prioDiff !== 0) return prioDiff;
    if (a.sameWorld !== b.sameWorld) return a.sameWorld ? -1 : 1;
    return a.target.frontmatter.id.localeCompare(b.target.frontmatter.id, 'ja');
  });

  // 本文を 1 行ずつ走査し、長い語が占有した範囲への短い部分語の重複マッチを防止
  for (let lineIdx = 0; lineIdx < cache.maskedLines.length; lineIdx++) {
    const maskedLine = cache.maskedLines[lineIdx];
    if (!maskedLine.trim()) continue;
    const rawLine = cache.rawLines[lineIdx] ?? maskedLine;
    const occupiedRanges: Array<[number, number]> = [];

    for (const gTerm of globalTerms) {
      let searchFrom = 0;
      while (searchFrom <= maskedLine.length - gTerm.term.length) {
        const pos = maskedLine.indexOf(gTerm.term, searchFrom);
        if (pos === -1) break;
        const end = pos + gTerm.term.length;
        const overlaps = occupiedRanges.some(([s, e]) => pos < e && end > s);
        if (!overlaps) {
          occupiedRanges.push([pos, end]);
          const tId = gTerm.target.frontmatter.id;
          let bucket = targetMetaMap.get(tId);
          if (!bucket) {
            bucket = {
              target: gTerm.target,
              targetWorlds: normalizeEntryWorlds(gTerm.target.frontmatter.world),
              alreadyLinkedInSource: gTerm.alreadyLinkedInSource,
              sameWorld: gTerm.sameWorld,
              occurrences: [],
            };
            targetMetaMap.set(tId, bucket);
          }
          bucket.occurrences.push({
            line: lineIdx + 1,
            column: pos + 1,
            term: gTerm.term,
            termSource: gTerm.source,
            context: buildContextSnippet(rawLine, pos, gTerm.term.length, contextRadius),
            lineText: rawLine,
          });
        }
        searchFrom = pos + Math.max(1, gTerm.term.length);
      }
    }
  }

  const candidates: OutgoingEntryLinkCandidate[] = [];
  let unlinkedTargetCount = 0;
  let totalOccurrenceCount = 0;

  for (const bucket of targetMetaMap.values()) {
    bucket.occurrences.sort((a, b) => a.line - b.line || a.column - b.column);
    if (!bucket.alreadyLinkedInSource) {
      unlinkedTargetCount += 1;
    }
    totalOccurrenceCount += bucket.occurrences.length;
    candidates.push({
      targetId: bucket.target.frontmatter.id,
      targetLemma: bucket.target.frontmatter.lemma,
      targetCategory: bucket.target.frontmatter.category,
      targetWorlds: bucket.targetWorlds,
      alreadyLinkedInSource: bucket.alreadyLinkedInSource,
      sameWorld: bucket.sameWorld,
      occurrences: bucket.occurrences,
    });
  }

  candidates.sort((a, b) => {
    if (a.alreadyLinkedInSource !== b.alreadyLinkedInSource) {
      return a.alreadyLinkedInSource ? 1 : -1;
    }
    if (a.sameWorld !== b.sameWorld) {
      return a.sameWorld ? -1 : 1;
    }
    return (
      b.occurrences.length - a.occurrences.length ||
      a.targetId.localeCompare(b.targetId, 'ja')
    );
  });

  return {
    sourceId,
    sourceLemma: source.frontmatter.lemma,
    sourceFile: source.fileName,
    sourceWorlds,
    candidateTargetCount: candidates.length,
    unlinkedTargetCount,
    totalOccurrenceCount,
    candidates,
  };
}

/**
 * 全記事横断で「未リンク言及が多い記事」のランキングを作成する
 */
export function buildLinkCandidateRanking(
  allEntries: readonly LoadedEntry[],
  options: LinkCandidateOptions & { top?: number } = {},
): LinkCandidateRankingItem[] {
  const includeDrafts = options.includeDrafts ?? false;
  const includeHeadings = options.includeHeadings ?? false;
  const top = options.top ?? 20;

  const targetEntries = includeDrafts
    ? allEntries
    : allEntries.filter((e) => e.frontmatter.status === 'published');

  // 全記事のマスク済み本文を 1 回だけキャッシュして高速化
  const cacheMap = new Map<string, MaskedBodyCache>();
  for (const e of targetEntries) {
    cacheMap.set(e.frontmatter.id, prepareMaskedCache(e, includeHeadings));
  }

  const ranking: LinkCandidateRankingItem[] = [];
  for (const target of targetEntries) {
    const res = findLinkCandidatesForTarget(target, targetEntries, options, cacheMap);
    if (res.candidateEntryCount === 0) continue;
    ranking.push({
      targetId: res.targetId,
      targetLemma: res.targetLemma,
      targetCategory: target.frontmatter.category,
      targetWorlds: res.targetWorlds,
      candidateEntryCount: res.candidateEntryCount,
      unlinkedEntryCount: res.unlinkedEntryCount,
      totalOccurrenceCount: res.totalOccurrenceCount,
      terms: res.terms.map((t) => t.term),
    });
  }

  ranking.sort(
    (a, b) =>
      b.unlinkedEntryCount - a.unlinkedEntryCount ||
      b.candidateEntryCount - a.candidateEntryCount ||
      b.totalOccurrenceCount - a.totalOccurrenceCount ||
      a.targetId.localeCompare(b.targetId, 'ja'),
  );

  return top > 0 ? ranking.slice(0, top) : ranking;
}
