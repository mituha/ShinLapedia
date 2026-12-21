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
export const ENTRY_AUTHORS = ['genja', 'nekono-wanta', 'developer'] as const;
export type EntryAuthor = (typeof ENTRY_AUTHORS)[number];

export const ENTRY_AUTHOR_LABELS: Record<EntryAuthor, string> = {
  genja: 'げんじゃ',
  'nekono-wanta': '猫乃わん太',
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
 * 自作品からの取り込み出典
 * - repo / path は Private リポジトリ管理用の裏側データ（公開画面には非表示）
 * - work / url は閲覧者向けの作品ページ ID およびカクヨム公開作品ページ URL
 */
export const importSourceSchema = z
  .object({
    work: z.string().min(1).optional(),
    url: z.string().url('source.url は有効な URL を指定してください').optional(),
    repo: z.string().min(1).optional(),
    path: z.string().min(1).optional(),
  })
  .refine((v) => Boolean(v.work || v.url || v.repo), {
    message: '出典には work / url / repo のいずれか 1 つ以上を指定してください',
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
    errorMap: () => ({
      message: `generated.by は統制語彙（${ENTRY_AUTHORS.join(' / ')}）のいずれかを指定してください`,
    }),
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
    errorMap: () => ({
      message: `category は統制語彙（${ENTRY_CATEGORIES.join(' / ')}）のいずれかを指定してください`,
    }),
  }),
  tags: z.array(entryTagSchema).optional().default([]),
  synonyms: z.array(z.string().min(1)).optional().default([]),
  antonyms: z.array(z.string().min(1)).optional().default([]),
  status: z.enum(['published', 'draft']).default('draft'),
  author: z
    .enum(ENTRY_AUTHORS, {
      errorMap: () => ({
        message: `author は統制語彙（${ENTRY_AUTHORS.join(' / ')}）のいずれかを指定してください`,
      }),
    })
    .optional(),
  world: entryWorldSchema.optional(),
  /** 人物記事フォーマット: プロフィール表データ（任意、docs/dev/09 参照） */
  profile: personProfileSchema.optional(),
  /** 人物記事フォーマット: 関係リスト構造化データ（任意、docs/dev/09 参照） */
  relations: z.array(personRelationSchema).optional(),
  source: entrySourceSchema.optional(),
  sources: z.array(entrySourceSchema).optional().default([]),
  /** OKF 寄りの生成情報。今後の新規・更新は generated で記載する */
  generated: entryGeneratedSchema.optional(),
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

/**
 * 記事の読み・ルビ一覧を取得する（互換フィールド reading と新フィールド ruby を統合し重複除去）
 * - reading と ruby の両方が設定されている場合は [reading, ...ruby] の順で統合する
 * - ruby のみの場合は ruby の並び順（先頭が代表読み、2 番目以降が別読み）を返す
 */
export function getEntryRubies(
  frontmatter: Pick<EntryFrontmatter, 'reading' | 'ruby'>,
): string[] {
  const rawList: string[] = [];
  if (frontmatter.reading) {
    rawList.push(frontmatter.reading);
  }
  if (frontmatter.ruby !== undefined) {
    if (Array.isArray(frontmatter.ruby)) {
      rawList.push(...frontmatter.ruby);
    } else {
      rawList.push(frontmatter.ruby);
    }
  }

  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of rawList) {
    const normalized = item.normalize('NFC').trim();
    if (!normalized || seen.has(normalized)) continue;
    seen.add(normalized);
    result.push(normalized);
  }
  return result;
}

/**
 * 記事の代表読み（主読み）を取得する（未設定時は空文字）
 */
export function getPrimaryReading(
  frontmatter: Pick<EntryFrontmatter, 'reading' | 'ruby'>,
): string {
  return getEntryRubies(frontmatter)[0] ?? '';
}

/**
 * 記事の別読み（2 番目以降の読み・ルビ）配列を取得する
 */
export function getAltReadings(
  frontmatter: Pick<EntryFrontmatter, 'reading' | 'ruby'>,
): string[] {
  return getEntryRubies(frontmatter).slice(1);
}
