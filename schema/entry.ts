import { z } from 'zod';

/**
 * 統制カテゴリ一覧（仕様 §4・詳細仕様書 §4.2）
 */
export const ENTRY_CATEGORIES = [
  '人物',
  '組織',
  '地名',
  '種族・生物',
  '道具・アイテム',
  '技能・魔法',
  '現象・出来事',
  '概念',
  '書物・媒体',
  'その他',
] as const;

export type EntryCategory = (typeof ENTRY_CATEGORIES)[number];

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
 * 既存リポジトリからの取り込み出典
 */
export const importSourceSchema = z.object({
  repo: z.string().min(1, 'source.repo は必須です'),
  path: z.string().min(1, 'source.path は必須です'),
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
 * 記事タグスキーマ（URL セグメントとして安全であること）
 */
export const entryTagSchema = z
  .string()
  .min(1, 'tag は空にできません')
  .refine((v) => !FORBIDDEN_ID_CHARS_REGEX.test(v), {
    message: 'tag にファイル名・URL 禁止文字（/ \\ : * ? " < > | 等）は使用できません',
  });

/**
 * 記事 frontmatter スキーマ
 */
export const entryFrontmatterSchema = z.object({
  id: entryIdSchema,
  lemma: z.string().min(1, 'lemma（見出し語）は必須です'),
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
  source: entrySourceSchema.optional(),
  updated_at: dateStringSchema,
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
