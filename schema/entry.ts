import { stripRuby, transformToHtml } from 'novelaid-ruby';
import { z } from 'zod';
import { personProfileSchema, personRelationSchema } from './person.js';
import { entryWorldSchema } from './world.js';

/**
 * 統制カテゴリ一覧（仕様 §4・詳細仕様書 §4.2）
 */
export const ENTRY_CATEGORIES = [
  '世界観',
  '作品',
  '人物',
  '組織',
  '地名',
  '種族・生物',
  'モンスター・魔物',
  '道具・アイテム',
  '技能・魔法',
  '現象・出来事',
  '概念',
  '書物・媒体',
  '食べ物・料理',
  'その他',
] as const;

export type EntryCategory = (typeof ENTRY_CATEGORIES)[number];

/**
 * 記事の著者（任意・統制語彙）
 */
export const ENTRY_AUTHORS = ['genja', 'nekono-wanta', 'merlin', 'developer'] as const;
export type EntryAuthor = (typeof ENTRY_AUTHORS)[number];

export const ENTRY_AUTHOR_LABELS: Record<EntryAuthor, string> = {
  genja: 'げんじゃ',
  'nekono-wanta': '猫乃わん太',
  merlin: 'メルリン',
  developer: '水城みつは',
};

/**
 * ファイルシステムおよび URL パスで使用禁止とする文字
 */
export const FORBIDDEN_ID_CHARS_REGEX = /[\/\\:*?"<>|\x00-\x1f]/;

/**
 * 任意の文字列を正規化された記事 ID（NFC・前後空白除去・禁止文字置換）に変換する
 */
export function normalizeEntryId(raw: string): string {
  return raw
    .normalize('NFC')
    .trim()
    .replace(new RegExp(FORBIDDEN_ID_CHARS_REGEX.source, 'g'), '-');
}

/**
 * 記事 ID スキーマ（日本語統一・NFC 正規化済・禁止文字不可）
 */
export const entryIdSchema = z
  .string()
  .min(1, 'id は空にできません')
  .refine((v) => v === v.normalize('NFC'), {
    message: 'id は Unicode NFC 形式である必要があります',
  })
  .refine((v) => v === v.trim(), {
    message: 'id の前後に空白を含めることはできません',
  })
  .refine((v) => !FORBIDDEN_ID_CHARS_REGEX.test(v), {
    message: 'id にファイル名・URL 禁止文字（/ \\ : * ? " < > | 等）は使用できません',
  });

/**
 * 辞典メタデータ（lexical）の品詞統制語彙（Issue #426）
 */
export const PART_OF_SPEECH_VALUES = [
  '名詞',
  '固有名詞',
  '動名詞',
  '形容動詞',
  '動詞',
  '形容詞',
  '副詞',
  '感動詞',
  '接頭辞',
  '接尾辞',
  '連語・慣用句',
  'その他',
] as const;

export type PartOfSpeech = (typeof PART_OF_SPEECH_VALUES)[number];

/**
 * 辞典メタデータ（lexical）の語源の種類（語種）統制語彙（Issue #426）
 */
export const ETYMOLOGY_TYPE_VALUES = ['和語', '漢語', '外来語', '混種語', '造語'] as const;

export type EtymologyType = (typeof ETYMOLOGY_TYPE_VALUES)[number];

/**
 * 辞典部品の任意ネスト（frontmatter.lexical）
 * 将来の拡張（活用形・発音・派生語等）を妨げないよう .strict() にはしない
 */
export const entryLexicalSchema = z.object({
  part_of_speech: z
    .enum(PART_OF_SPEECH_VALUES, {
      error: `lexical.part_of_speech は統制語彙（${PART_OF_SPEECH_VALUES.join(' / ')}）のいずれかを指定してください`,
    })
    .optional(),
  etymology_type: z
    .enum(ETYMOLOGY_TYPE_VALUES, {
      error: `lexical.etymology_type は統制語彙（${ETYMOLOGY_TYPE_VALUES.join(' / ')}）のいずれかを指定してください`,
    })
    .optional(),
});

export type EntryLexical = z.infer<typeof entryLexicalSchema>;

const sourceYearSchema = z.preprocess(
  (value) => (typeof value === 'number' && Number.isFinite(value) ? String(value) : value),
  z.string().min(1, 'source.year は空にできません'),
);

/**
 * 自作品からの取り込み出典および実在文献・Web の書誌情報出典
 * - repo / path は Private リポジトリ管理用の裏側データ（公開画面には非表示）
 * - work / url は閲覧者向けの作品ページ ID およびカクヨム公開作品ページ URL
 * - title / author / year は実在文献・Web 等の書誌情報（Issue #426、任意）
 */
export const importSourceSchema = z
  .object({
    work: z.string().min(1).optional(),
    title: z.string().min(1).optional(),
    author: z.string().min(1).optional(),
    year: sourceYearSchema.optional(),
    url: z.url('source.url は有効な URL を指定してください').optional(),
    repo: z.string().min(1).optional(),
    path: z.string().min(1).optional(),
  })
  .refine((v) => Boolean(v.work || v.title || v.url || v.repo), {
    message: '出典には work / title / url / repo のいずれか 1 つ以上を指定してください',
  });

/**
 * AI タスクによる生成出典（仕様 §7・Q7）
 */
export const aiSourceSchema = z.object({
  generator: z.string().min(1, 'source.generator は必須です'),
  model: z.string().min(1, 'source.model は必須です'),
  prompt_version: z.string().min(1).optional(),
});

export const entrySourceSchema = z.union([importSourceSchema, aiSourceSchema]);

export type EntrySource = z.infer<typeof entrySourceSchema>;

/**
 * YAML パーサが Date オブジェクトとして読み込んだ日付も YYYY-MM-DD へ正規化する
 */
/** OKF 寄りの生成情報（generated.by / generated.at）。日時はオフセット付き ISO 8601 */
export const entryGeneratedSchema = z.object({
  by: z.enum(ENTRY_AUTHORS, {
    error: `generated.by は統制語彙（${ENTRY_AUTHORS.join(' / ')}）のいずれかを指定してください`,
  }),
  at: z.preprocess(
    (value) => (value instanceof Date && !Number.isNaN(value.getTime()) ? value.toISOString() : value),
    z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?(\.\d+)?(Z|[+-]\d{2}:\d{2})$/, 'generated.at はオフセット付き ISO 8601 日時で指定してください'),
  ),
});

const dateStringSchema = z.preprocess(
  (value) => {
    if (value instanceof Date && !Number.isNaN(value.getTime())) {
      return value.toISOString().slice(0, 10);
    }
    return value;
  },
  z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'updated_at は YYYY-MM-DD 形式で指定してください'),
);

/**
 * 推奨タグ一覧（2026-12-14 開発者決定）
 * - カテゴリーより細かい小分類。カテゴリーとの重複は許容する
 * - 一般的に分かりやすい単一名のみ（複合名は使わない）
 * - 統制外タグも許容する（所属組織名タグ等）。validate は表記ゆれの提案のみ行う
 */
export const ENTRY_TAGS = [
  'ダンジョン', '探索者', '探索', '魔法', 'スキル', '役職', 'ステータス', '状態異常',
  '鑑定', 'モンスター', '動物', '植物', '種族', '生物', '施設', '学校',
  '自然', '街', '商店', '地名', '世界観', '信仰', '職業', '身分',
  '政治', '軍事', '商業', '組織', '武器', '防具', '衣服', '装備',
  'アイテム', '魔道具', '薬', '回復', '素材', '貨幣', '財宝', '乗り物',
  '食事', '書物', '記録', '配信', 'ゲーム', '芸術', '図表', '天気',
  '行事', '異世界', '移動', '創作', '時間', '心', '方向', '暮らし',
  '人名', '姓', '名', '現象', '言語', '戦闘', 'ファンタジー', '精霊',
] as const;

export type EntryTag = (typeof ENTRY_TAGS)[number];

/**
 * 既知の表記ゆれ → 推奨タグ。validate が警告で置き換えを提案する（エラーにはしない）
 */
export const ENTRY_TAG_ALIASES: Record<string, string> = {
  魔物: 'モンスター',
  迷宮: 'ダンジョン',
  魔導具: '魔道具',
  学園: '学校',
  生活用品: 'アイテム',
  食料: '食事',
};

/**
 * 記事タグスキーマ。推奨タグ以外（所属組織名タグ等）も許容する
 */
export const entryTagSchema = z
  .string()
  .min(1, 'tag は空にできません')
  .regex(/^[^/\\:*?"<>|#\s]+$/, 'tag に禁止文字（/ \\ : * ? " < > | # 空白）は使えません');

/**
 * 記事の読み・ルビ（単一文字列または文字列配列）
 * - 今後の新規・更新記事は ruby を基本とする（複数読み・独自ルビは配列で記述）
 * - 先頭要素を代表読み（主読み）、2 番目以降を別読みとして扱う
 */
export const entryRubySchema = z.union([
  z.string().min(1, 'ruby は空にできません'),
  z.array(z.string().min(1, 'ruby 配列の要素は空にできません')),
]);

export type EntryRuby = z.infer<typeof entryRubySchema>;

/**
 * 記事 frontmatter スキーマ
 */
export const entryFrontmatterSchema = z.object({
  id: entryIdSchema,
  lemma: z.string().min(1, 'lemma（見出し語）は必須です'),
  /** 読み・ルビ（単一または配列。新規・更新記事の推奨書式） */
  ruby: entryRubySchema.optional(),
  /** 旧書式（互換読み取り用・単数）。既存記事の互換維持のために残す */
  reading: z.string().optional().default(''),
  category: z.enum(ENTRY_CATEGORIES, {
    error: `category は統制語彙（${ENTRY_CATEGORIES.join(' / ')}）のいずれかを指定してください`,
  }),
  tags: z.array(entryTagSchema).optional().default([]),
  synonyms: z.array(z.string().min(1)).optional().default([]),
  antonyms: z.array(z.string().min(1)).optional().default([]),
  status: z.enum(['published', 'draft']).default('draft'),
  author: z
    .enum(ENTRY_AUTHORS, {
      error: `author は統制語彙（${ENTRY_AUTHORS.join(' / ')}）のいずれかを指定してください`,
    })
    .optional(),
  world: entryWorldSchema.optional(),
  /** 辞典部品の任意ネスト（品詞・語源の種類など、Issue #426） */
  lexical: entryLexicalSchema.optional(),
  /** 人物記事フォーマット: プロフィール表データ（任意、docs/dev/09 参照） */
  profile: personProfileSchema.optional(),
  /** 人物記事フォーマット: 関係リスト構造化データ（任意、docs/dev/09 参照） */
  relations: z.array(personRelationSchema).optional(),
  source: entrySourceSchema.optional(),
  sources: z.array(entrySourceSchema).optional().default([]),
  /** OKF 寄りの生成情報。今後の新規・更新は generated で記載する */
  generated: entryGeneratedSchema.optional(),
  /** 本文の追記・修正・部分調整に関わった別筆者（OKF カスタム拡張。主著者と重複する要素は読み取り時に除去） */
  contributors: z
    .array(
      z.enum(ENTRY_AUTHORS, {
        error: `contributors の要素は統制語彙（${ENTRY_AUTHORS.join(' / ')}）のいずれかを指定してください`,
      }),
    )
    .optional(),
  /** OKF v0.2 標準の検証情報（verified.by / verified.at）。例: メルリン作成→げんじゃ検証 */
  verified: entryGeneratedSchema.optional(),
  /** 旧書式（互換読み取り用）。generated.at が無い場合に使う */
  updated_at: dateStringSchema.optional(),
}).refine((v) => Boolean(v.generated?.at || v.updated_at), {
  message: 'generated.at か updated_at のいずれかが必要です',
});

export type EntryFrontmatter = z.infer<typeof entryFrontmatterSchema>;

/**
 * 出典が AI 生成かどうかを判定する型ガード
 */
export function isAiSource(
  source: EntrySource | undefined,
): source is z.infer<typeof aiSourceSchema> {
  return source !== undefined && 'generator' in source;
}

/**
 * 単一 source と複数 sources を統一配列として取得する
 */
export function getEntrySources(
  frontmatter: Pick<EntryFrontmatter, 'source' | 'sources'>,
): EntrySource[] {
  const list: EntrySource[] = [];
  if (frontmatter.source) {
    list.push(frontmatter.source);
  }
  if (frontmatter.sources && frontmatter.sources.length > 0) {
    list.push(...frontmatter.sources);
  }
  return list;
}

/** 著者を取得する（generated.by 優先、旧 author フォールバック） */
export function getEntryAuthor(
  frontmatter: Pick<EntryFrontmatter, 'generated' | 'author'>,
): EntryAuthor | undefined {
  return frontmatter.generated?.by ?? frontmatter.author;
}

/** 本文の編集協力者（主著者を除いた重複なし配列）を取得する */
export function getEntryContributors(
  frontmatter: Pick<EntryFrontmatter, 'generated' | 'author' | 'contributors'>,
): EntryAuthor[] {
  const primary = getEntryAuthor(frontmatter);
  const seen = new Set<EntryAuthor>();
  const result: EntryAuthor[] = [];
  for (const c of frontmatter.contributors ?? []) {
    if (c === primary || seen.has(c)) continue;
    seen.add(c);
    result.push(c);
  }
  return result;
}

/** 主著者＋編集協力者の全著者配列（重複なし）を取得する */
export function getAllEntryAuthors(
  frontmatter: Pick<EntryFrontmatter, 'generated' | 'author' | 'contributors'>,
): EntryAuthor[] {
  const primary = getEntryAuthor(frontmatter);
  const contributors = getEntryContributors(frontmatter);
  return primary ? [primary, ...contributors] : contributors;
}

const CATEGORY_AUTO_PROPER_NOUN: Partial<Record<EntryCategory, string>> = {
  人物: '固有名詞・人名',
  地名: '固有名詞・地名',
  組織: '固有名詞・組織名',
  作品: '固有名詞',
  世界観: '固有名詞',
};

/**
 * 見出し下の辞書風ラベル（品詞・語種）を解決する（Issue #426）
 * - lexical.part_of_speech が明示されていれば最優先
 * - 未指定時はカテゴリーから固有名詞ラベルを自動判定（人物/地名/組織/作品/世界観）
 * - lexical.etymology_type があれば続けて並べる（例: ['名詞', '混種語'] -> 〔名詞・混種語〕）
 */
export function getResolvedLexicalTags(
  frontmatter: Pick<EntryFrontmatter, 'category' | 'lexical'>,
): string[] {
  const tags: string[] = [];
  const pos = frontmatter.lexical?.part_of_speech ?? CATEGORY_AUTO_PROPER_NOUN[frontmatter.category];
  if (pos) {
    tags.push(pos);
  }
  if (frontmatter.lexical?.etymology_type) {
    tags.push(frontmatter.lexical.etymology_type);
  }
  return tags;
}

/** 更新日時文字列を取得する（generated.at 優先、旧 updated_at フォールバック） */
export function getEntryUpdatedAt(
  frontmatter: Pick<EntryFrontmatter, 'generated' | 'updated_at'>,
): string {
  return frontmatter.generated?.at ?? frontmatter.updated_at ?? '';
}

/** 更新日時の表示用文字列（日時の場合は日付部分のみ） */
export function getEntryUpdatedDate(
  frontmatter: Pick<EntryFrontmatter, 'generated' | 'updated_at'>,
): string {
  return getEntryUpdatedAt(frontmatter).slice(0, 10);
}

export interface ResolvedEntryRuby {
  /** 元の文字列（ルビ記法または素の読み） */
  raw: string;
  /** 検索・並び替え・一覧表示用のプレーン読み（ルビ記法から読みを展開した値） */
  reading: string;
  /** カクヨム記法ルビを含むか */
  isRubyNotation: boolean;
  /** 親文字（ルビ記法の場合のみ stripRuby した文字列、素の読みの場合は null） */
  baseText: string | null;
  /** 由来（先頭見出し or frontmatter） */
  source: 'heading' | 'frontmatter';
}

function escapeHtmlText(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function normalizeReadingKey(value: string): string {
  return value
    .normalize('NFKC')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/[\u30a1-\u30f6]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60));
}

/**
 * 文字列がカクヨム記法ルビを含むか判定する（novelaid-ruby 準拠）
 */
export function hasRubyNotation(value: string): boolean {
  if (!value) return false;
  return /<ruby>/i.test(transformToHtml(escapeHtmlText(value)));
}

/**
 * 本文の最初の非空行にある H1 見出し（`# ...`）のテキストを抽出する
 * - 本文途中からの抽出は一切行わない
 */
export function extractLeadingHeadingText(body: string | undefined): string | null {
  if (!body) return null;
  const lines = body.replace(/\r\n/g, '\n').split('\n');
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const match = trimmed.match(/^#\s+(.+?)\s*$/);
    return match ? match[1].normalize('NFC').trim() : null;
  }
  return null;
}

/**
 * 本文先頭 H1 にルビ記法が含まれている場合、その見出し文字列を返す
 */
export function extractHeadingRuby(body: string | undefined): string | null {
  const heading = extractLeadingHeadingText(body);
  if (!heading) return null;
  return hasRubyNotation(heading) ? heading : null;
}

/**
 * ルビ記法または素の読みから、検索・並び替え・一覧表示用のプレーン読みを取り出す
 * - ルビ記法の場合は `<ruby>親<rt>よみ</rt></ruby>` を `よみ` に置換し、ルビ対象外のかな・カタカナ等も保持する
 */
export function extractPlainReading(value: string): string {
  const normalized = value.normalize('NFC').trim();
  if (!normalized) return '';
  if (!hasRubyNotation(normalized)) {
    return normalized;
  }
  const html = transformToHtml(normalized);
  return html
    .replace(/<rp>[^<]*<\/rp>/gi, '')
    .replace(/<ruby>([\s\S]*?)<rt>([\s\S]*?)<\/rt><\/ruby>/gi, '$2')
    .normalize('NFC')
    .trim();
}

/**
 * ルビ記法文字列を HTML エスケープした上で安全な `<ruby>親<rt>よみ</rt></ruby>` HTML へ変換する
 */
export function renderRubyNotationHtml(value: string): string {
  return transformToHtml(escapeHtmlText(value.normalize('NFC').trim()));
}

/**
 * 記事の読み・ルビ候補を優先順位付き（先頭見出しルビ → reading → ruby）で解決し、
 * 正規化読みベースで重複除去して返す
 */
export function resolveEntryRubies(
  frontmatter: Pick<EntryFrontmatter, 'reading' | 'ruby'>,
  body?: string,
): ResolvedEntryRuby[] {
  const candidates: Array<{ raw: string; source: 'heading' | 'frontmatter' }> = [];

  const headingRuby = extractHeadingRuby(body);
  if (headingRuby) {
    candidates.push({ raw: headingRuby, source: 'heading' });
  }
  if (frontmatter.reading) {
    candidates.push({ raw: frontmatter.reading, source: 'frontmatter' });
  }
  if (frontmatter.ruby !== undefined) {
    if (Array.isArray(frontmatter.ruby)) {
      for (const item of frontmatter.ruby) {
        candidates.push({ raw: item, source: 'frontmatter' });
      }
    } else {
      candidates.push({ raw: frontmatter.ruby, source: 'frontmatter' });
    }
  }

  const seenKeys = new Set<string>();
  const result: ResolvedEntryRuby[] = [];
  for (const { raw, source } of candidates) {
    const normalizedRaw = raw.normalize('NFC').trim();
    if (!normalizedRaw) continue;
    const isNotation = hasRubyNotation(normalizedRaw);
    const reading = extractPlainReading(normalizedRaw);
    if (!reading) continue;
    const key = normalizeReadingKey(reading);
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    result.push({
      raw: normalizedRaw,
      reading,
      isRubyNotation: isNotation,
      baseText: isNotation ? stripRuby(normalizedRaw).normalize('NFC').trim() : null,
      source,
    });
  }
  return result;
}

/**
 * ルビ記法を含む見出し・ruby・reading の親文字が題名（lemma）と一致するかを検証し、
 * 不一致があればエラーメッセージ配列を返す（素の読みは対象外）
 */
export function validateRubyNotationBaseTexts(
  frontmatter: Pick<EntryFrontmatter, 'lemma' | 'reading' | 'ruby'>,
  body?: string,
): string[] {
  const expectedBase = stripRuby(frontmatter.lemma).normalize('NFC').trim();
  const targets: Array<{ label: string; raw: string }> = [];

  const headingRuby = extractHeadingRuby(body);
  if (headingRuby) {
    targets.push({ label: '先頭見出し', raw: headingRuby });
  }
  if (frontmatter.reading) {
    targets.push({ label: 'reading', raw: frontmatter.reading });
  }
  if (frontmatter.ruby !== undefined) {
    const items = Array.isArray(frontmatter.ruby) ? frontmatter.ruby : [frontmatter.ruby];
    for (const item of items) {
      targets.push({ label: 'ruby', raw: item });
    }
  }

  const errors: string[] = [];
  for (const { label, raw } of targets) {
    const normalized = raw.normalize('NFC').trim();
    if (!normalized || !hasRubyNotation(normalized)) continue;
    const actualBase = stripRuby(normalized).normalize('NFC').trim();
    if (actualBase !== expectedBase) {
      errors.push(
        `${label} のルビ記法 "${normalized}" の親文字 "${actualBase}" が題名 "${expectedBase}" と一致しません`,
      );
    }
  }
  return errors;
}

/**
 * 記事の代表ルビ情報（先頭要素）を取得する（未設定時は null）
 */
export function getPrimaryEntryRuby(
  frontmatter: Pick<EntryFrontmatter, 'reading' | 'ruby'>,
  body?: string,
): ResolvedEntryRuby | null {
  return resolveEntryRubies(frontmatter, body)[0] ?? null;
}

/**
 * 記事のプレーン読み一覧を取得する（先頭見出しルビ・互換 reading・新 ruby を統合し重複除去）
 * - ルビ記法が含まれる場合は読みだけを展開して返す（検索・並び替え・一覧での記法漏れ防止）
 */
export function getEntryRubies(
  frontmatter: Pick<EntryFrontmatter, 'reading' | 'ruby'>,
  body?: string,
): string[] {
  return resolveEntryRubies(frontmatter, body).map((r) => r.reading);
}

/**
 * 記事の代表読み（主読み・プレーン文字列）を取得する（未設定時は空文字）
 */
export function getPrimaryReading(
  frontmatter: Pick<EntryFrontmatter, 'reading' | 'ruby'>,
  body?: string,
): string {
  return resolveEntryRubies(frontmatter, body)[0]?.reading ?? '';
}

/**
 * 記事の別読み（2 番目以降のプレーン読み）配列を取得する
 */
export function getAltReadings(
  frontmatter: Pick<EntryFrontmatter, 'reading' | 'ruby'>,
  body?: string,
): string[] {
  return resolveEntryRubies(frontmatter, body)
    .slice(1)
    .map((r) => r.reading);
}
