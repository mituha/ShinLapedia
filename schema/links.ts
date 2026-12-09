import { normalizeEntryId } from './entry.js';

export type InternalLinkKind = 'wikilink' | 'markdown';

export interface ExtractedLink {
  raw: string;
  target: string;
  label?: string;
  kind: InternalLinkKind;
}

export interface ExtractedImage {
  raw: string;
  target: string;
  alt?: string;
  kind: 'wikilink-embed' | 'markdown-image';
}

export interface ExtractedReferences {
  links: ExtractedLink[];
  images: ExtractedImage[];
}

/**
 * フェンスドコードブロックとインラインコードを空白でマスクし、誤検出を防ぐ
 */
function stripCodeRegions(markdown: string): string {
  // 1. フェンスドコードブロック (``` ... ``` または ~~~ ... ~~~)
  let masked = markdown.replace(/(^|\r?\n)(```|~~~)[^\r\n]*\r?\n[\s\S]*?\r?\n\2(?=\r?\n|$)/g, (m) =>
    m.replace(/[^\r\n]/g, ' '),
  );
  // 2. インラインコード (`...`)
  masked = masked.replace(/`[^`\r\n]+`/g, (m) => ' '.repeat(m.length));
  return masked;
}

/**
 * 安全な URL デコード
 */
function safeDecodeURIComponent(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/**
 * 本文 Markdown から内部リンク（[[見出し語]] / [表示名](記事名.md)）と
 * 埋め込み画像（![[image.png]] / ![alt](path)）を統一的に抽出する
 */
export function extractReferences(markdown: string): ExtractedReferences {
  const text = stripCodeRegions(markdown);
  const links: ExtractedLink[] = [];
  const images: ExtractedImage[] = [];

  // 1. Obsidian 埋め込み画像: ![[image.png]] または ![[image.png|alt]]
  const wikiEmbedRegex = /!\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g;
  for (const match of text.matchAll(wikiEmbedRegex)) {
    const target = match[1].normalize('NFC').trim();
    if (!target) continue;
    images.push({
      raw: match[0],
      target,
      alt: match[2]?.trim(),
      kind: 'wikilink-embed',
    });
  }

  // 2. 標準 Markdown 画像: ![alt](path)（外部 URL は除外）
  const mdImageRegex = /!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
  for (const match of text.matchAll(mdImageRegex)) {
    const href = match[2].trim();
    if (/^(https?:\/\/|data:)/i.test(href)) continue;
    images.push({
      raw: match[0],
      target: safeDecodeURIComponent(href).replace(/^\.\//, '').normalize('NFC'),
      alt: match[1].trim() || undefined,
      kind: 'markdown-image',
    });
  }

  // 3. Obsidian WikiLink: [[見出し語]] / [[見出し語|表示名]] / [[見出し語#節]]
  const wikiLinkRegex = /(?<!!)\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]+))?\]\]/g;
  for (const match of text.matchAll(wikiLinkRegex)) {
    const target = normalizeEntryId(match[1]);
    if (!target) continue;
    links.push({
      raw: match[0],
      target,
      label: match[2]?.trim(),
      kind: 'wikilink',
    });
  }

  // 4. Markdown 相対リンク: [表示名](記事名.md) / [表示名](./記事名.md#節)
  const mdLinkRegex = /(?<!!)\[([^\]]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
  for (const match of text.matchAll(mdLinkRegex)) {
    const href = match[2].trim();
    if (/^(https?:\/\/|mailto:|#)/i.test(href)) continue;
    const withoutHash = href.split('#')[0];
    if (!withoutHash.toLowerCase().endsWith('.md')) continue;
    const decoded = safeDecodeURIComponent(withoutHash)
      .replace(/^\.\//, '')
      .replace(/\.md$/i, '');
    // サブパスが含まれる場合はファイル名部分をターゲットとする
    const baseName = decoded.split('/').pop() ?? decoded;
    const target = normalizeEntryId(baseName);
    if (!target) continue;
    links.push({
      raw: match[0],
      target,
      label: match[1].trim(),
      kind: 'markdown',
    });
  }

  return { links, images };
}
