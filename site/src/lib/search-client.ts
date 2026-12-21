import MiniSearch from 'minisearch';
import type { WorldId } from '../../../schema/world.js';

export interface SearchDocument {
  id: string;
  lemma: string;
  reading: string;
  altReadings: string[];
  altReadingsText: string;
  category: string;
  world: WorldId[];
  worldLabels: string[];
  worldLabelsText: string;
  tags: string[];
  tagsText: string;
  rubyReading: string;
  bodyText: string;
  excerpt: string;
}

export interface SearchHit {
  id: string;
  lemma: string;
  reading: string;
  altReadings: string[];
  category: string;
  world: WorldId[];
  worldLabels: string[];
  tags: string[];
  excerpt: string;
  score: number;
}

/**
 * カタカナをひらがなへ正規化し、ひらがな／カタカナの表記ゆれを吸収する
 */
function katakanaToHiragana(text: string): string {
  return text.replace(/[\u30a1-\u30f6]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60));
}

/**
 * 日本語バイグラム（2-gram）＋英数字単語トークナイザ
 */
export function tokenizeJapanese(text: string): string[] {
  if (!text) return [];
  const normalized = katakanaToHiragana(text.normalize('NFKC').toLowerCase());
  const tokens: string[] = [];

  // 1. 英数字の単語トークン
  for (const m of normalized.matchAll(/[a-z0-9]+/g)) {
    tokens.push(m[0]);
  }

  // 2. 日本語連続セグメント（ひらがな・長音・漢字）を 2-gram 分割（1文字語はそのまま保持）
  for (const m of normalized.matchAll(/[\u3041-\u3096ー々〇\u4e00-\u9fff]+/g)) {
    const seg = m[0];
    if (seg.length === 1) {
      tokens.push(seg);
    } else {
      for (let i = 0; i < seg.length - 1; i++) {
        tokens.push(seg.slice(i, i + 2));
      }
    }
  }

  return tokens;
}

/**
 * SearchDocument 配列から MiniSearch インスタンスを構築する
 */
export function createSearchIndex(documents: SearchDocument[]): MiniSearch<SearchDocument> {
  const index = new MiniSearch<SearchDocument>({
    fields: [
      'lemma',
      'reading',
      'altReadingsText',
      'tagsText',
      'rubyReading',
      'category',
      'worldLabelsText',
      'bodyText',
    ],
    storeFields: [
      'id',
      'lemma',
      'reading',
      'altReadings',
      'category',
      'world',
      'worldLabels',
      'tags',
      'excerpt',
    ],
    tokenize: tokenizeJapanese,
    processTerm: (term) => term,
  });
  index.addAll(documents);
  return index;
}

/**
 * クエリ文字列で全文検索を実行する
 */
export function searchEntries(
  index: MiniSearch<SearchDocument>,
  query: string,
  limit = 20,
): SearchHit[] {
  const trimmed = query.trim();
  if (!trimmed) return [];

  const results = index.search(trimmed, {
    combineWith: 'AND',
    prefix: true,
    boost: {
      lemma: 5,
      reading: 4,
      altReadingsText: 3.5,
      tagsText: 3,
      rubyReading: 2.5,
      category: 2,
      worldLabelsText: 2,
      bodyText: 1,
    },
  });

  return results.slice(0, limit).map((r) => ({
    id: String(r.id),
    lemma: String(r.lemma ?? r.id),
    reading: String(r.reading ?? ''),
    altReadings: Array.isArray(r.altReadings) ? (r.altReadings as string[]) : [],
    category: String(r.category ?? ''),
    world: Array.isArray(r.world) ? (r.world as WorldId[]) : [],
    worldLabels: Array.isArray(r.worldLabels) ? (r.worldLabels as string[]) : [],
    tags: Array.isArray(r.tags) ? (r.tags as string[]) : [],
    excerpt: String(r.excerpt ?? ''),
    score: r.score,
  }));
}
