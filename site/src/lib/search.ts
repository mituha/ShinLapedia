import MiniSearch from 'minisearch';
import { normalizeEntryWorlds, WORLD_LABELS, type WorldId } from '../../../schema/world.js';
import { stripDuplicateHeader } from './markdown.js';
import { extractRubyText, stripRuby } from './ruby.js';
import type { WikiEntry } from './wiki-data.js';

export interface SearchDocument {
  id: string;
  lemma: string;
  reading: string;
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
 * 記事本文から Markdown 記法とルビ記号を取り除き、検索・抜粋用プレーンテキストを生成する
 */
export function stripMarkdownForSearch(body: string, lemma: string): string {
  let text = stripDuplicateHeader(body, lemma);
  // novelaidraw コードブロックの生 DSL は抜粋ノイズになるため除去し、title 行のみ残す
  text = text.replace(
    /(^|\r?\n)(```|~~~)[ \t]*(?:novelaidraw|novelaid-draw|ndraw)\b[^\r\n]*\r?\n([\s\S]*?)\r?\n\2(?=\r?\n|$)/gi,
    (_m, lead: string, _fence: string, code: string) => {
      const titleMatch = code.match(/^\s*title\s*:\s*(.+)$/m);
      return titleMatch ? `${lead}${titleMatch[1].trim()}` : lead;
    },
  );
  // 埋め込み画像除去
  text = text.replace(/!\[\[[^\]]+\]\]/g, ' ');
  text = text.replace(/!\[[^\]]*\]\([^)]+\)/g, ' ');
  // リンクを表示テキストへ展開
  text = text.replace(/\[\[([^\]|#]+)(?:#[^\]|]*)?\|([^\]]+)\]\]/g, '$2');
  text = text.replace(/\[\[([^\]|#]+)(?:#[^\]|]*)?\]\]/g, '$1');
  text = text.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
  // Markdown 装飾記号を除去
  text = text.replace(/^#{1,6}\s+/gm, '');
  text = text.replace(/^>\s?/gm, '');
  text = text.replace(/^---+\s*$/gm, ' ');
  text = text.replace(/^\s*[-*+]\s+/gm, '');
  text = text.replace(/^\s*\d+\.\s+/gm, '');
  text = text.replace(/[*_`~]/g, '');
  // novelaid-ruby でルビ・傍点記号を除去
  text = stripRuby(text);
  return text.replace(/\s+/g, ' ').trim();
}

/**
 * 公開記事配列から検索インデックス用ドキュメント配列を生成する
 */
export function buildSearchDocuments(entries: WikiEntry[]): SearchDocument[] {
  return entries.map((entry) => {
    const fm = entry.frontmatter;
    const bodyText = stripMarkdownForSearch(entry.body, fm.lemma);
    const rawRuby = extractRubyText(entry.body);
    const uniqueRuby = Array.from(new Set(rawRuby.split(/\s+/).filter(Boolean))).join(' ');
    const excerpt = bodyText.length > 120 ? `${bodyText.slice(0, 120)}…` : bodyText;

    const worlds = normalizeEntryWorlds(fm.world);
    const worldLabels = worlds.map((w) => WORLD_LABELS[w]);

    return {
      id: fm.id,
      lemma: fm.lemma,
      reading: fm.reading,
      category: fm.category,
      world: worlds,
      worldLabels,
      worldLabelsText: worldLabels.join(' '),
      tags: fm.tags,
      tagsText: fm.tags.join(' '),
      rubyReading: uniqueRuby,
      bodyText,
      excerpt,
    };
  });
}

/**
 * SearchDocument 配列から MiniSearch インスタンスを構築する
 */
export function createSearchIndex(documents: SearchDocument[]): MiniSearch<SearchDocument> {
  const index = new MiniSearch<SearchDocument>({
    fields: ['lemma', 'reading', 'tagsText', 'rubyReading', 'category', 'worldLabelsText', 'bodyText'],
    storeFields: ['id', 'lemma', 'reading', 'category', 'world', 'worldLabels', 'tags', 'excerpt'],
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
    category: String(r.category ?? ''),
    world: Array.isArray(r.world) ? (r.world as WorldId[]) : [],
    worldLabels: Array.isArray(r.worldLabels) ? (r.worldLabels as string[]) : [],
    tags: Array.isArray(r.tags) ? (r.tags as string[]) : [],
    excerpt: String(r.excerpt ?? ''),
    score: r.score,
  }));
}
