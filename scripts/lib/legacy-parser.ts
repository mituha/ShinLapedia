import matter from 'gray-matter';
import YAML from 'yaml';
import {
  ENTRY_TAG_ALIASES,
  ENTRY_TAGS,
  entryFrontmatterSchema,
  normalizeEntryId,
  type EntryCategory,
  type EntryFrontmatter,
} from '../../schema/entry.js';

export interface LegacyParseOptions {
  fileName: string;
  repo: string;
  sourcePath: string;
  updatedAt: string;
  defaultStatus?: 'published' | 'draft';
  defaultCategory?: EntryCategory;
}

export interface ParsedLegacyEntry {
  frontmatter: EntryFrontmatter;
  body: string;
  detectedPartOfSpeech?: string;
}

const ADMIN_TAGS = new Set(['draft', 'character', 'wip', 'system']);

/**
 * カクヨム記法のルビ（|親文字《よみ》 / 親文字《よみ》）と傍点（《《...》》）を除去し、プレーンテキストを得る
 */
export function stripKakuyomuRuby(text: string): string {
  return text
    .replace(/《《([^》]+)》》/g, '$1')
    .replace(/[|｜]([^《\r\n]+)《[^》]+》/g, '$1')
    .replace(/《[^》]+》/g, '');
}

/**
 * 旧 partOfSpeech・ディレクトリパス・見出し語・タグから統制カテゴリを初期推定する
 */
export function inferCategory(params: {
  partOfSpeech?: string;
  sourcePath?: string;
  lemma: string;
  tags?: string[];
  defaultCategory?: EntryCategory;
}): EntryCategory {
  const { partOfSpeech, sourcePath = '', lemma, defaultCategory } = params;
  const pos = partOfSpeech?.trim() ?? '';
  const normPath = sourcePath.replace(/\\/g, '/');

  // 1. 明確な旧 partOfSpeech マッピング
  if (pos === 'アイテム') return '道具・アイテム';
  if (pos === '教育機関') return '組織';
  if (pos === '現象') return '現象・出来事';

  // 2. ディレクトリ構造からの推定（設定資料リポジトリ向け）
  if (normPath.includes('登場人物/')) return '人物';
  if (normPath.includes('組織・社会/')) return '組織';
  if (normPath.includes('地理/')) return '地名';
  if (normPath.includes('法則・体系/')) return '技能・魔法';

  // 3. 見出し語からのヒューリスティック推定（辞典記事の 名詞/固有名詞 を適切に振り分け）
  if (/(迷宮|王国|都市|隠し部屋|祭壇|ダンジョン$)/.test(lemma)) return '地名';
  if (/(ギルド|高等学校|学園|協会|帝国)/.test(lemma)) return '組織';
  if (/(モンスター|スライム|ダークエルフ|獣人|ゴブリン|魔物)/.test(lemma)) return '種族・生物';
  if (/(ガイドブック|辞典|書物|事典)/.test(lemma)) return '書物・媒体';
  if (/(アイテム|回復薬|蘇生薬|貴重品|素材|オーブ|エアフォン|アプリ|ポーション|魔道具|マップ)/.test(lemma)) {
    return '道具・アイテム';
  }
  if (/(スキル|テイム|魔法|魔術|気配察知)/.test(lemma)) return '技能・魔法';
  if (/(再構築|現象|事件)/.test(lemma)) return '現象・出来事';

  return defaultCategory ?? '概念';
}

/**
 * 指定された見出し（例: "類義語", "対義語"）配下の箇条書き項目を抽出する
 */
function extractSectionListItems(body: string, headingName: string): string[] {
  const lines = body.replace(/\r\n/g, '\n').split('\n');
  const headingPattern = new RegExp(`^##\\s+${headingName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
  let inSection = false;
  const items: string[] = [];

  for (const line of lines) {
    if (!inSection) {
      if (headingPattern.test(line.trim())) {
        inSection = true;
      }
      continue;
    }
    if (/^##\s+/.test(line) || /^---+\s*$/.test(line.trim())) {
      break;
    }
    const bullet = line.match(/^\s*[-*]\s+(.+?)\s*$/);
    if (!bullet) continue;
    let raw = bullet[1].trim();
    const wiki = raw.match(/^\[\[(.+?)\]\]$/);
    if (wiki) {
      let inner = wiki[1].trim();
      // 先頭の「|」（カクヨム記法ルビ開始記号）を除去しつつ、通常の [[対象|別名]] は左側を採用
      if (inner.startsWith('|')) {
        inner = inner.slice(1);
      } else if (inner.includes('|')) {
        inner = inner.split('|')[0];
      }
      if (inner.includes('#')) {
        inner = inner.split('#')[0];
      }
      // カクヨム記法ルビ 《...》 を除去して見出し語本体を得る
      raw = inner.replace(/《[^》]*》/g, '').trim();
    } else {
      const md = raw.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
      if (md) {
        raw = md[2].replace(/^\.\//, '').replace(/\.md$/i, '').trim();
      }
    }
    const normalized = raw.normalize('NFC').trim();
    if (normalized && !items.includes(normalized)) {
      items.push(normalized);
    }
  }
  return items;
}

/**
 * 本文末尾の `#タグ1 #タグ2` 行を抽出して除去する
 */
function extractAndStripTrailingHashtags(body: string): { tags: string[]; cleanedBody: string } {
  const lines = body.replace(/\r\n/g, '\n').split('\n');
  // 末尾の空行をトリム
  while (lines.length > 0 && lines[lines.length - 1].trim() === '') {
    lines.pop();
  }
  if (lines.length === 0) {
    return { tags: [], cleanedBody: '' };
  }

  const lastLine = lines[lines.length - 1].trim();
  // 行全体が #タグ の列挙（スペース区切り）で構成されている場合のみ抽出
  if (/^(#[^\s#]+)(\s+#[^\s#]+)*$/.test(lastLine)) {
    const tags = lastLine
      .split(/\s+/)
      .map((t) => t.replace(/^#/, '').normalize('NFC').trim())
      .filter(Boolean);
    lines.pop();
    while (lines.length > 0 && lines[lines.length - 1].trim() === '') {
      lines.pop();
    }
    // タグ行直前の区切り線 --- も合わせて除去
    if (lines.length > 0 && /^---+$/.test(lines[lines.length - 1].trim())) {
      lines.pop();
      while (lines.length > 0 && lines[lines.length - 1].trim() === '') {
        lines.pop();
      }
    }
    return { tags, cleanedBody: lines.join('\n').trim() };
  }

  return { tags: [], cleanedBody: lines.join('\n').trim() };
}

/**
 * 既存 Markdown を ShinLapedia の frontmatter 付き記事へ変換する
 */
export function parseLegacyMarkdown(raw: string, options: LegacyParseOptions): ParsedLegacyEntry {
  const parsed = matter(raw);
  const existingData = (parsed.data ?? {}) as Record<string, unknown>;
  const rawBody = parsed.content.replace(/\r\n/g, '\n').trim();

  // 1. 見出し語（H1 優先・カクヨム記法ルビを除去、なければファイル名）
  const h1Match = rawBody.match(/^#\s+(.+?)\s*$/m);
  const fallbackLemma = options.fileName.replace(/\.md$/i, '').normalize('NFC').trim();
  const rawLemma = h1Match ? stripKakuyomuRuby(h1Match[1]) : fallbackLemma;
  const lemma = rawLemma.normalize('NFC').trim();
  const id = normalizeEntryId(lemma);

  // 2. 読み・品詞行（例: *かづのだいさんだんじょん* 【固有名詞】）
  const subHeaderMatch = rawBody.match(/^\*([^*\r\n]+)\*\s*【([^】\r\n]+)】/m);
  const reading = subHeaderMatch ? subHeaderMatch[1].normalize('NFC').trim() : '';
  const detectedPartOfSpeech = subHeaderMatch ? subHeaderMatch[2].normalize('NFC').trim() : undefined;

  // 3. 類義語・対義語
  const synonyms = extractSectionListItems(rawBody, '類義語');
  const antonyms = extractSectionListItems(rawBody, '対義語');

  // 4. タグ（既存 frontmatter + 末尾 #タグ行を統合し、ルビ記号・管理用タグを整理）
  const { tags: trailingTags, cleanedBody } = extractAndStripTrailingHashtags(rawBody);
  const existingTags = Array.isArray(existingData.tags)
    ? existingData.tags.map((t) => String(t)).filter(Boolean)
    : [];
  const mergedTags = Array.from(
    new Set(
      [...existingTags, ...trailingTags]
        .map((t) => normalizeEntryId(stripKakuyomuRuby(t)))
        .filter((t) => t.length > 0 && !ADMIN_TAGS.has(t.toLowerCase()))
        // 表記ゆれを推奨タグへ寄せ、推奨タグ以外は取り込まない（レガシー取り込み時のみ）
        .map((t) => ENTRY_TAG_ALIASES[t] ?? t)
        .filter((t) => (ENTRY_TAGS as readonly string[]).includes(t)),
    ),
  );

  // 5. 統制カテゴリ推定
  const category = inferCategory({
    partOfSpeech: detectedPartOfSpeech,
    sourcePath: options.sourcePath,
    lemma,
    tags: mergedTags,
    defaultCategory: options.defaultCategory,
  });

  const frontmatter = entryFrontmatterSchema.parse({
    id,
    lemma,
    reading,
    category,
    tags: mergedTags,
    synonyms,
    antonyms,
    status: options.defaultStatus ?? 'published',
    source: {
      repo: options.repo,
      path: options.sourcePath.replace(/\\/g, '/'),
    },
    updated_at: options.updatedAt,
  });

  return {
    frontmatter,
    body: cleanedBody,
    detectedPartOfSpeech,
  };
}

/**
 * EntryFrontmatter と本文を UTF-8 YAML frontmatter 付き Markdown にシリアライズする
 */
export function formatEntryMarkdown(frontmatter: EntryFrontmatter, body: string): string {
  const ordered: Record<string, unknown> = {
    id: frontmatter.id,
    lemma: frontmatter.lemma,
    reading: frontmatter.reading,
    category: frontmatter.category,
    tags: frontmatter.tags,
    synonyms: frontmatter.synonyms,
    antonyms: frontmatter.antonyms,
    status: frontmatter.status,
  };
  if (frontmatter.source) {
    ordered.source = frontmatter.source;
  }
  ordered.updated_at = frontmatter.updated_at;

  const yamlText = YAML.stringify(ordered, {
    lineWidth: 0,
    singleQuote: false,
  }).trimEnd();

  return `---\n${yamlText}\n---\n\n${body.trim()}\n`;
}
