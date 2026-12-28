import { getAltReadings, getPrimaryReading } from '../../../schema/entry.js';
import { extractReferences } from '../../../schema/links.js';
import { replaceNovelaidrawBlocks } from '../../../schema/novelaidraw-fence.js';
import { normalizeEntryWorlds, WORLD_LABELS, type WorldId } from '../../../schema/world.js';
import type { DailyEntryItem, DailyEntryLink, DailyEntryWorldBadge } from './daily-entry.js';
import { stripDuplicateHeader } from './markdown.js';
import { stripRuby } from './ruby.js';
import type { EntryRef, WikiEntry } from './wiki-data.js';

export interface BuildDailyEntriesOptions {
  /** 概要の最小文字数。これ未満の極端に短い記事は除外する（既定: 20） */
  minExcerptLength?: number;
  /** 概要の最大文字数（既定: 180） */
  maxExcerptLength?: number;
  /** 概要の最大文数（既定: 3） */
  maxSentences?: number;
  /** 関連項目リンクの最大件数（既定: 5） */
  maxRelatedLinks?: number;
  /** 被リンク表示の最大件数（既定: 5） */
  maxBacklinks?: number;
}

function cleanPlainText(raw: string): string {
  let text = raw;
  // novelaidraw 対象コードブロックを除去
  text = replaceNovelaidrawBlocks(text, () => ' ');
  // 埋め込み画像除去
  text = text.replace(/!\[\[[^\]]+\]\]/g, ' ');
  text = text.replace(/!\[[^\]]*\]\([^)]+\)/g, ' ');
  // 内部リンク・Markdown リンクを表示テキストへ展開
  text = text.replace(/\[\[([^\]|#]+)(?:#[^\]|]*)?\|([^\]]+)\]\]/g, '$2');
  text = text.replace(/\[\[([^\]|#]+)(?:#[^\]|]*)?\]\]/g, '$1');
  text = text.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
  // Markdown 装飾記号を除去
  text = text.replace(/^>\s?/gm, '');
  text = text.replace(/[*_`~]/g, '');
  // カクヨム記法ルビ・傍点記号を除去
  text = stripRuby(text);
  return text.replace(/\s+/g, ' ').trim();
}

/**
 * 記事本文から閲覧者コメント件数を数える
 */
export function countEntryComments(body: string): number {
  const lines = body.split(/\r?\n/);
  let inComments = false;
  let count = 0;
  for (const line of lines) {
    const trimmed = line.trim();
    if (/^##\s+閲覧者コメント/.test(trimmed)) {
      inComments = true;
      continue;
    }
    if (inComments && /^##\s+/.test(trimmed)) {
      inComments = false;
      continue;
    }
    if (inComments && /^[-*+]\s+/.test(trimmed)) {
      count += 1;
    }
  }
  return count;
}

/**
 * 記事の「## 概要」節（なければ冒頭段落）から 2〜3 文程度の概要抜粋を抽出する
 */
export function extractDailyExcerpt(
  entry: WikiEntry,
  maxSentences = 3,
  maxLength = 180,
): string {
  const cleanedBody = stripDuplicateHeader(entry.body, entry.frontmatter.lemma);
  const lines = cleanedBody.split(/\r?\n/);

  // 1. 「## 概要」または「## 意味」節の本文段落を優先抽出
  let inTargetSection = false;
  let inCodeFence = false;
  const sectionLines: string[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (/^(```|~~~)/.test(trimmed)) {
      inCodeFence = !inCodeFence;
      continue;
    }
    if (inCodeFence) continue;

    if (/^##\s+(概要|意味)\b/.test(trimmed)) {
      inTargetSection = true;
      continue;
    }
    if (inTargetSection) {
      if (/^##\s+/.test(trimmed)) break;
      if (!trimmed) {
        if (sectionLines.length > 0 && sectionLines.join(' ').length >= 80) break;
        continue;
      }
      if (/^###\s+/.test(trimmed) || /^---+$/.test(trimmed) || /^\|/.test(trimmed)) {
        if (sectionLines.length > 0) break;
        continue;
      }
      if (/^[-*+]\s+/.test(trimmed) && sectionLines.length > 0) break;
      sectionLines.push(trimmed.replace(/^[-*+]\s+/, ''));
    }
  }

  // 2. 該当節がなければ本文先頭の非見出し段落を使う
  let rawText = sectionLines.join(' ');
  if (!rawText) {
    inCodeFence = false;
    const fallbackLines: string[] = [];
    for (const line of lines) {
      const trimmed = line.trim();
      if (/^(```|~~~)/.test(trimmed)) {
        inCodeFence = !inCodeFence;
        continue;
      }
      if (inCodeFence) continue;
      if (!trimmed) {
        if (fallbackLines.length > 0 && fallbackLines.join(' ').length >= 80) break;
        continue;
      }
      if (
        /^#{1,6}\s+/.test(trimmed) ||
        /^---+$/.test(trimmed) ||
        /^\|/.test(trimmed) ||
        /^[-*+]\s+/.test(trimmed)
      ) {
        if (fallbackLines.length > 0) break;
        continue;
      }
      fallbackLines.push(trimmed);
    }
    rawText = fallbackLines.join(' ');
  }

  const plain = cleanPlainText(rawText);
  if (!plain) return '';

  // 句点「。」区切りで最大 maxSentences 文まで結合（ただし maxLength を大きく超えない範囲）
  const sentences = plain.match(/[^。！？!?]+[。！？!?]?/g) ?? [plain];
  let result = '';
  let count = 0;
  for (const s of sentences) {
    const piece = s.trim();
    if (!piece) continue;
    if (count > 0 && result.length + piece.length > maxLength) {
      break;
    }
    result += piece;
    count += 1;
    if (count >= maxSentences || result.length >= maxLength) {
      break;
    }
  }

  if (result.length > maxLength) {
    return `${result.slice(0, maxLength)}…`;
  }
  return result;
}

/**
 * 公開済み記事配列から「今日の項目・ランダム記事」用の軽量データ配列を構築する（ビルド時専用）
 */
export function buildDailyEntryItems(
  entries: readonly WikiEntry[],
  publishedIds: ReadonlySet<string>,
  worldEntryMap: ReadonlyMap<WorldId, EntryRef>,
  options: BuildDailyEntriesOptions = {},
): DailyEntryItem[] {
  const minExcerptLength = options.minExcerptLength ?? 20;
  const maxExcerptLength = options.maxExcerptLength ?? 180;
  const maxSentences = options.maxSentences ?? 3;
  const maxRelatedLinks = options.maxRelatedLinks ?? 5;
  const maxBacklinks = options.maxBacklinks ?? 5;

  const publishedEntries = entries.filter((e) => e.frontmatter.status === 'published');
  const lemmaById = new Map<string, string>(
    publishedEntries.map((e) => [e.frontmatter.id, e.frontmatter.lemma]),
  );

  const allItems: DailyEntryItem[] = publishedEntries.map((entry) => {
    const fm = entry.frontmatter;
    const excerpt = extractDailyExcerpt(entry, maxSentences, maxExcerptLength);

    // 世界観バッジ（世界観記事がある場合は entryId を付与）
    const worlds: DailyEntryWorldBadge[] = normalizeEntryWorlds(fm.world).map((worldId) => {
      const worldEntry = worldEntryMap.get(worldId);
      return {
        id: worldId,
        label: WORLD_LABELS[worldId],
        ...(worldEntry && worldEntry.id !== fm.id ? { entryId: worldEntry.id } : {}),
      };
    });

    // 本文から公開済み関連項目リンクを抽出（自身除外・重複除去）
    const refs = extractReferences(entry.body);
    const seenRelated = new Set<string>([fm.id]);
    const relatedLinks: DailyEntryLink[] = [];
    for (const link of refs.links) {
      if (relatedLinks.length >= maxRelatedLinks) break;
      if (!publishedIds.has(link.target) || seenRelated.has(link.target)) continue;
      seenRelated.add(link.target);
      relatedLinks.push({
        id: link.target,
        lemma: lemmaById.get(link.target) ?? link.target,
      });
    }

    // 被リンク（上位 N 件＋総件数）
    const backlinks: DailyEntryLink[] = entry.backlinks.slice(0, maxBacklinks).map((b) => ({
      id: b.id,
      lemma: b.lemma,
    }));

    // 閲覧者コメント件数
    const commentCount = countEntryComments(entry.body);

    // 控えめな加筆ヒント（作者の深掘り用）
    const hints: string[] = [];
    if (fm.category === '人物' && !fm.profile) {
      hints.push('プロフィール未整備');
    }
    if (fm.category !== '作品' && fm.category !== '世界観' && commentCount === 0) {
      hints.push('閲覧者コメント未付与');
    }

    const primaryReading = getPrimaryReading(fm, entry.body);
    const altReadings = getAltReadings(fm, entry.body);

    return {
      id: fm.id,
      lemma: fm.lemma,
      reading: primaryReading,
      ...(altReadings.length > 0 ? { altReadings } : {}),
      category: fm.category,
      worlds,
      synonyms: fm.synonyms,
      excerpt,
      relatedLinks,
      backlinks,
      backlinkCount: entry.backlinks.length,
      commentCount,
      hints,
    };
  });

  // 概要が極端に短い記事は除外（全件除外になる場合のみフォールバック）
  const filtered = allItems.filter((item) => item.excerpt.length >= minExcerptLength);
  return filtered.length > 0 ? filtered : allItems;
}
