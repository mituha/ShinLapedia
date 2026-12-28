import { getAltReadings, getPrimaryReading } from '../../../schema/entry.js';
import {
  extractNovelaidrawTitleFromDsl,
  replaceNovelaidrawBlocks,
} from '../../../schema/novelaidraw-fence.js';
import { normalizeEntryWorlds, WORLD_LABELS } from '../../../schema/world.js';
import { stripDuplicateHeader } from './markdown.js';
import { extractRubyText, stripRuby } from './ruby.js';
import {
  createSearchIndex,
  searchEntries,
  tokenizeJapanese,
  type SearchDocument,
  type SearchHit,
} from './search-client.js';
import type { WikiEntry } from './wiki-data.js';

export {
  createSearchIndex,
  searchEntries,
  tokenizeJapanese,
  type SearchDocument,
  type SearchHit,
};

/**
 * 記事本文から Markdown 記法とルビ記号を取り除き、検索・抜粋用プレーンテキストを生成する
 */
export function stripMarkdownForSearch(body: string, lemma: string): string {
  let text = stripDuplicateHeader(body, lemma);
  // novelaidraw 対象コードブロックの生 DSL は抜粋ノイズになるため除去し、title / タイトル行のみ残す
  text = replaceNovelaidrawBlocks(
    text,
    (block) => extractNovelaidrawTitleFromDsl(block.code) ?? '',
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
    const reading = getPrimaryReading(fm, entry.body);
    const altReadings = getAltReadings(fm, entry.body);

    return {
      id: fm.id,
      lemma: fm.lemma,
      reading,
      altReadings,
      altReadingsText: altReadings.join(' '),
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
