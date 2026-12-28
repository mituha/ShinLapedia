import { marked } from 'marked';
import { normalizeEntryId } from '../../../schema/entry.js';
import {
  replaceNovelaidrawBlocks,
  type ExtractedNovelaidrawBlock,
} from '../../../schema/novelaidraw-fence.js';
import { renderNovelaidrawFigureHtml } from './novelaidraw.js';
import { entryUrl, getBasePath } from './paths.js';
import { applyRubyToHtml, stripRuby } from './ruby.js';

export interface RenderMarkdownOptions {
  lemma: string;
  publishedIds: Set<string>;
  basePath?: string;
}

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/**
 * 記事ページのヘッダーで lemma・reading・category を構造化表示するため、
 * 本文先頭の重複 H1 見出しおよび `*よみ* 【品詞】` 行のみレンダリング時に取り除く
 */
export function stripDuplicateHeader(body: string, lemma: string): string {
  const lines = body.replace(/\r\n/g, '\n').split('\n');
  let i = 0;

  while (i < lines.length && lines[i].trim() === '') i++;

  // 先頭 H1 が見出し語と一致する場合は除去
  if (i < lines.length) {
    const h1 = lines[i].match(/^#\s+(.+?)\s*$/);
    if (h1) {
      const plainH1 = stripRuby(h1[1]).normalize('NFC').trim();
      const plainLemma = stripRuby(lemma).normalize('NFC').trim();
      if (plainH1 === plainLemma) {
        i++;
        while (i < lines.length && lines[i].trim() === '') i++;
      }
    }
  }

  // 直後に `*よみ* 【品詞】` 行がある場合は除去
  if (i < lines.length && /^\*[^*\r\n]+\*\s*【[^】\r\n]+】\s*$/.test(lines[i].trim())) {
    i++;
    while (i < lines.length && lines[i].trim() === '') i++;
  }

  return lines.slice(i).join('\n');
}

/**
 * 記事本文 Markdown を静的 HTML（内部リンク解決＋novelaid-ruby ルビ・傍点変換済）へ変換する
 * 未作成リンクは案 A に従い、装飾なしの通常テキストとして展開する
 */
export function renderEntryMarkdown(body: string, options: RenderMarkdownOptions): string {
  const { lemma, publishedIds, basePath } = options;
  const cleaned = stripDuplicateHeader(body, lemma);

  // コードブロック・インラインコードを一時退避してリンク置換から保護
  const placeholders: string[] = [];
  const stash = (raw: string): string => {
    const idx = placeholders.length;
    placeholders.push(raw);
    return `@@SHINLAPEDIA_CODE_${idx}@@`;
  };

  let text = cleaned.replace(
    /(^|\r?\n)(```|~~~)[^\r\n]*\r?\n[\s\S]*?\r?\n\2(?=\r?\n|$)/g,
    (m) => stash(m),
  );
  text = text.replace(/`[^`\r\n]+`/g, (m) => stash(m));

  // 1. Obsidian 埋め込み画像: ![[image.png]] / ![[image.png|alt]]
  text = text.replace(/!\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, rawTarget: string, rawAlt?: string) => {
    const target = rawTarget.normalize('NFC').trim();
    const alt = escapeHtmlAttr((rawAlt ?? target).trim());
    const src = escapeHtmlAttr(`${getBasePath(basePath)}images/${encodeURIComponent(target)}`);
    return `<figure class="wiki-image"><img src="${src}" alt="${alt}" loading="lazy" /></figure>`;
  });

  // 2. Obsidian WikiLink: [[見出し語]] / [[見出し語|表示名]] / [[見出し語#節]]
  text = text.replace(
    /(?<!!)\[\[([^\]|#]+)(?:#([^\]|]*))?(?:\|([^\]]+))?\]\]/g,
    (_, rawTarget: string, _hash?: string, rawLabel?: string) => {
      const target = normalizeEntryId(rawTarget);
      const display = (rawLabel ?? rawTarget).trim();
      if (publishedIds.has(target)) {
        const href = escapeHtmlAttr(entryUrl(target, basePath));
        return `<a href="${href}" class="wiki-link">${display}</a>`;
      }
      // 未作成リンクは通常テキストとして表示（案 A）
      return display;
    },
  );

  // 3. Markdown 相対リンク: [表示名](記事名.md) / [表示名](./記事名.md#節)
  text = text.replace(
    /(?<!!)\[([^\]]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g,
    (fullMatch: string, label: string, rawHref: string) => {
      const href = rawHref.trim();
      if (/^(https?:\/\/|mailto:|#)/i.test(href)) {
        return fullMatch;
      }
      const withoutHash = href.split('#')[0];
      if (!withoutHash.toLowerCase().endsWith('.md')) {
        return fullMatch;
      }
      const decoded = safeDecode(withoutHash)
        .replace(/^\.\//, '')
        .replace(/\.md$/i, '');
      const baseName = decoded.split('/').pop() ?? decoded;
      const target = normalizeEntryId(baseName);

      if (publishedIds.has(target)) {
        const url = escapeHtmlAttr(entryUrl(target, basePath));
        return `<a href="${url}" class="wiki-link">${label}</a>`;
      }
      // 未作成リンクは通常テキストとして表示（案 A）
      return label;
    },
  );

  // 退避していたコード領域を復元
  text = text.replace(/@@SHINLAPEDIA_CODE_(\d+)@@/g, (_, idx: string) => placeholders[Number(idx)] ?? '');

  // Markdown -> HTML
  const html = marked.parse(text, {
    gfm: true,
    breaks: false,
    async: false,
  }) as string;

  // カクヨム記法ルビ・傍点変換（novelaid-ruby）
  return applyRubyToHtml(html);
}

/**
 * 記事本文 Markdown を非同期で静的 HTML へ変換する
 * - novelaidraw 対象コードブロック（novelaidraw / novelaid / ndraw / novelaid-draw / radar / novelaid-radar）を
 *   ビルド時 SVG（ズーム・パン・2 テーマ追従付き）へ展開
 * - SVG 内テキストへの二重ルビ変換を防ぐため、applyRubyToHtml() の後に差し戻す
 */
export async function renderEntryMarkdownAsync(
  body: string,
  options: RenderMarkdownOptions,
): Promise<string> {
  const diagramBlocks: ExtractedNovelaidrawBlock[] = [];
  const replacedBody = replaceNovelaidrawBlocks(body, (block) => {
    const idx = diagramBlocks.length;
    diagramBlocks.push(block);
    return `\n@@SHINLAPEDIA_NDRAW_${idx}@@\n`;
  });

  const html = renderEntryMarkdown(replacedBody, options);
  if (diagramBlocks.length === 0) {
    return html;
  }

  const renderedFigures = await Promise.all(
    diagramBlocks.map((block) =>
      renderNovelaidrawFigureHtml(block.code, { type: block.overrideType }),
    ),
  );

  return html.replace(
    /(?:<p>)?@@SHINLAPEDIA_NDRAW_(\d+)@@(?:<\/p>)?/g,
    (_m, idx: string) => renderedFigures[Number(idx)] ?? '',
  );
}
