/**
 * ShinLapedia 内で novelaidraw 図ブロックとして扱うフェンスコードブロックの
 * 共通抽出・置換・上位 type 解決ヘルパー。
 *
 * 描画（site/src/lib/markdown.ts）、検索抜粋（site/src/lib/search.ts）、
 * 日替わり抜粋（site/src/lib/daily-entry-builder.ts）、構文検証（scripts/validate.ts）の
 * 4 経路で完全に同一のブロック判定ロジックを共有する。
 */

export const SHINLAPEDIA_NOVELAIDRAW_LANGUAGES = [
  'novelaidraw',
  'novelaid',
  'ndraw',
  'novelaid-draw',
  'radar',
  'novelaid-radar',
] as const;

export type NovelaidrawFenceLanguage = (typeof SHINLAPEDIA_NOVELAIDRAW_LANGUAGES)[number];

/**
 * novelaidraw 0.20.0 系でサポートされる全 7 図種
 */
export type NovelaidrawDiagramKind =
  | 'relation'
  | 'family'
  | 'floor'
  | 'plot'
  | 'map'
  | 'panel'
  | 'radar';

export interface ExtractedNovelaidrawBlock {
  /** フェンス言語タグ（小文字正規化済み） */
  language: NovelaidrawFenceLanguage;
  /** 言語タグに由来する暗黙の上位 type 指定（radar / novelaid-radar のみ 'radar'） */
  overrideType?: NovelaidrawDiagramKind;
  /** コードブロック本文（LF 正規化済み） */
  code: string;
  /** 開きフェンス行（1 始まり） */
  fenceStartLine: number;
  /** コード本文開始行（1 始まり） */
  contentStartLine: number;
  /** 閉じフェンス行（1 始まり） */
  fenceEndLine: number;
}

const TARGET_LANGUAGE_SET = new Set<string>(SHINLAPEDIA_NOVELAIDRAW_LANGUAGES);

/**
 * 言語タグが ShinLapedia の novelaidraw 描画・検証対象かどうか判定する
 */
export function isNovelaidrawFenceLanguage(language: string): language is NovelaidrawFenceLanguage {
  return TARGET_LANGUAGE_SET.has(language.toLowerCase());
}

/**
 * 言語タグから暗黙の上位 type 指定を解決する
 * - radar / novelaid-radar -> 'radar'
 * - それ以外 -> undefined（DSL 先頭キーワードまたはフロントマター type: を使用）
 */
export function inferNovelaidrawOverrideType(
  language: string,
): NovelaidrawDiagramKind | undefined {
  const normalized = language.toLowerCase();
  if (normalized === 'radar' || normalized === 'novelaid-radar') {
    return 'radar';
  }
  return undefined;
}

interface ScannedBlock extends ExtractedNovelaidrawBlock {
  /** 0 始まりの開きフェンス行インデックス */
  startIndex: number;
  /** 0 始まりの閉じフェンス行インデックス */
  endIndex: number;
}

function scanClosedNovelaidrawBlocks(lines: readonly string[]): ScannedBlock[] {
  const blocks: ScannedBlock[] = [];
  let activeFence: {
    fenceChar: string;
    fenceLen: number;
    language: string;
    startIndex: number;
    contentLines: string[];
  } | null = null;

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];

    if (!activeFence) {
      const openMatch = rawLine.match(/^\s{0,3}(`{3,}|~{3,})(.*)$/);
      if (openMatch) {
        const fence = openMatch[1];
        const info = openMatch[2].trim();
        // バッククォートフェンスの info string にバッククォートが含まれる場合は CommonMark 仕様上フェンスではない
        if (fence[0] === '`' && info.includes('`')) {
          continue;
        }
        const langToken = info.split(/\s+/)[0]?.toLowerCase() ?? '';
        activeFence = {
          fenceChar: fence[0],
          fenceLen: fence.length,
          language: langToken,
          startIndex: i,
          contentLines: [],
        };
      }
      continue;
    }

    const closeRe = new RegExp(`^\\s{0,3}${activeFence.fenceChar}{${activeFence.fenceLen},}[ \\t]*$`);
    if (closeRe.test(rawLine)) {
      if (isNovelaidrawFenceLanguage(activeFence.language)) {
        blocks.push({
          language: activeFence.language,
          overrideType: inferNovelaidrawOverrideType(activeFence.language),
          code: activeFence.contentLines.join('\n'),
          fenceStartLine: activeFence.startIndex + 1,
          contentStartLine: activeFence.startIndex + 2,
          fenceEndLine: i + 1,
          startIndex: activeFence.startIndex,
          endIndex: i,
        });
      }
      activeFence = null;
      continue;
    }

    activeFence.contentLines.push(rawLine);
  }

  return blocks;
}

/**
 * Markdown テキストから閉じられた novelaidraw 対象コードブロックをすべて抽出する。
 * 非対象のコードフェンス（例: ```markdown）も開閉を追跡するため、入れ子例示を誤検出しない。
 */
export function extractNovelaidrawBlocks(markdown: string): ExtractedNovelaidrawBlock[] {
  if (!markdown) return [];
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  return scanClosedNovelaidrawBlocks(lines).map(
    ({ startIndex: _s, endIndex: _e, ...block }) => block,
  );
}

/**
 * Markdown テキスト内の novelaidraw 対象コードブロックをコールバックの返り値で置換する。
 * 対象ブロックが 0 件の場合は元の文字列をそのまま返す。
 */
export function replaceNovelaidrawBlocks(
  markdown: string,
  replacer: (block: ExtractedNovelaidrawBlock, index: number) => string,
): string {
  if (!markdown) return markdown;
  const normalized = markdown.replace(/\r\n/g, '\n');
  const lines = normalized.split('\n');
  const blocks = scanClosedNovelaidrawBlocks(lines);
  if (blocks.length === 0) return markdown;

  const output: string[] = [];
  let cursor = 0;

  blocks.forEach((scanned, index) => {
    for (let i = cursor; i < scanned.startIndex; i++) {
      output.push(lines[i]);
    }
    const { startIndex: _s, endIndex: _e, ...block } = scanned;
    output.push(replacer(block, index));
    cursor = scanned.endIndex + 1;
  });

  for (let i = cursor; i < lines.length; i++) {
    output.push(lines[i]);
  }

  return output.join('\n');
}

/**
 * DSL 先頭の YAML フロントマターから title / タイトル を抽出する（検索インデックス用）
 */
export function extractNovelaidrawTitleFromDsl(code: string): string | undefined {
  const fmMatch = code.replace(/\r\n/g, '\n').match(/^\s*---\n([\s\S]*?)\n---(?:\n|$)/);
  if (!fmMatch) return undefined;
  const titleMatch = fmMatch[1].match(/^\s*(?:title|タイトル)\s*:\s*(.+?)\s*$/m);
  if (!titleMatch) return undefined;
  const raw = titleMatch[1].trim();
  if (
    (raw.startsWith('"') && raw.endsWith('"') && raw.length >= 2) ||
    (raw.startsWith("'") && raw.endsWith("'") && raw.length >= 2)
  ) {
    return raw.slice(1, -1).trim() || undefined;
  }
  return raw || undefined;
}
