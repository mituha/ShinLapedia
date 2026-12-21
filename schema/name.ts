import { z } from 'zod';

export const NAME_KINDS = ['surname', 'given_name', 'place'] as const;
export type NameKind = (typeof NAME_KINDS)[number];

export const NAME_GENDERS = ['male', 'female', 'neutral'] as const;
export type NameGender = (typeof NAME_GENDERS)[number];

export const NAME_GENDER_LABELS: Record<NameGender, string> = {
  male: '男性',
  female: '女性',
  neutral: '中性',
};

export const PLACE_TYPES = [
  'city',
  'district',
  'station',
  'nature',
  'facility',
  'region',
] as const;
export type PlaceType = (typeof PLACE_TYPES)[number];

export const PLACE_TYPE_LABELS: Record<PlaceType, string> = {
  city: '都市・市区町村',
  district: '町・地区',
  station: '駅・交通',
  nature: '自然・地形',
  facility: '施設・ランドマーク',
  region: '架空県・地方',
};

export const NAME_CULTURES = ['ja-modern', 'fantasy-western', 'ja-historical'] as const;
export type NameCulture = (typeof NAME_CULTURES)[number];

export const NAME_CULTURE_LABELS: Record<NameCulture, string> = {
  'ja-modern': '和風・現代',
  'fantasy-western': '異世界・西洋風',
  'ja-historical': '和風・古典',
};

/**
 * data/names/tags.yaml スキーマ（統制タグ定義）
 */
export const nameTagDefinitionSchema = z.object({
  name: z.string().min(1),
  group: z.string().min(1),
  description: z.string().min(1),
});

export const nameTagsConfigSchema = z.object({
  tags: z.array(nameTagDefinitionSchema).min(1),
});

export type NameTagDefinition = z.infer<typeof nameTagDefinitionSchema>;
export type NameTagsConfig = z.infer<typeof nameTagsConfigSchema>;

const baseNameFields = {
  id: z
    .string()
    .regex(/^[a-z]{2}-\d{3,}$/, 'id は "sn-001" / "gn-001" / "pl-001" 形式で指定してください'),
  text: z
    .string()
    .min(1, 'text は必須です')
    .refine((v) => v === v.normalize('NFC').trim(), 'text は NFC 正規化済み・前後空白なしにしてください'),
  reading: z
    .string()
    .min(1, 'reading は必須です')
    .regex(/^[\u3041-\u3096ー]+$/, 'reading はひらがな（長音含む）で指定してください'),
  culture: z.enum(NAME_CULTURES).default('ja-modern'),
  tags: z.array(z.string().min(1)).min(1, 'tags は 1 つ以上指定してください'),
  note: z.string().optional().default(''),
  status: z.enum(['published', 'draft']).default('published'),
};

export const surnameRecordSchema = z.object({
  ...baseNameFields,
  kind: z.literal('surname'),
});

export const givenNameRecordSchema = z.object({
  ...baseNameFields,
  kind: z.literal('given_name'),
  gender: z.enum(NAME_GENDERS),
});

export const placeRecordSchema = z.object({
  ...baseNameFields,
  kind: z.literal('place'),
  place_type: z.enum(PLACE_TYPES),
});

export const nameRecordSchema = z.discriminatedUnion('kind', [
  surnameRecordSchema,
  givenNameRecordSchema,
  placeRecordSchema,
]);

export type SurnameRecord = z.infer<typeof surnameRecordSchema>;
export type GivenNameRecord = z.infer<typeof givenNameRecordSchema>;
export type PlaceRecord = z.infer<typeof placeRecordSchema>;
export type NameRecord = z.infer<typeof nameRecordSchema>;

/**
 * data/names/place-parts.yaml スキーマ（地名の語幹・接尾辞／接頭辞 合成パーツ）
 */
export const placeStemSchema = z.object({
  id: z.string().regex(/^st-\d{3,}$/, 'stem id は "st-001" 形式で指定してください'),
  text: z
    .string()
    .min(1, 'text は必須です')
    .refine((v) => v === v.normalize('NFC').trim(), 'text は NFC 正規化済み・前後空白なしにしてください'),
  reading: z
    .string()
    .min(1, 'reading は必須です')
    .regex(/^[\u3041-\u3096ー]+$/, 'reading はひらがな（長音含む）で指定してください'),
  culture: z.enum(NAME_CULTURES),
  tags: z.array(z.string().min(1)).min(1, 'tags は 1 つ以上指定してください'),
  note: z.string().optional().default(''),
});

export const placeAffixSchema = z.object({
  id: z.string().regex(/^af-\d{3,}$/, 'affix id は "af-001" 形式で指定してください'),
  text: z
    .string()
    .min(1, 'text は必須です')
    .refine((v) => v === v.normalize('NFC').trim(), 'text は NFC 正規化済み・前後空白なしにしてください'),
  reading: z
    .string()
    .min(1, 'reading は必須です')
    .regex(/^[\u3041-\u3096ー]+$/, 'reading はひらがな（長音含む）で指定してください'),
  /** 読みの揺れ候補（任意。主読み reading に加えて選択可能なひらがな読み） */
  reading_variants: z
    .array(
      z
        .string()
        .min(1)
        .regex(/^[\u3041-\u3096ー]+$/, 'reading_variants はひらがな（長音含む）で指定してください'),
    )
    .optional()
    .default([]),
  culture: z.enum(NAME_CULTURES),
  place_type: z.enum(PLACE_TYPES),
  position: z.enum(['prefix', 'suffix']).default('suffix'),
  tags: z.array(z.string().min(1)).optional().default([]),
  /** 相性条件: 語幹がいずれか 1 つ以上持つべきタグ（任意） */
  required_stem_tags: z.array(z.string().min(1)).optional().default([]),
  /** 相性条件: 語幹に禁止するタグ（任意） */
  excluded_stem_tags: z.array(z.string().min(1)).optional().default([]),
  /** 相性条件: 語幹の最小文字数（任意） */
  min_stem_length: z.number().int().min(1).optional(),
  /** 相性条件: 語幹の最大文字数（任意） */
  max_stem_length: z.number().int().min(1).optional(),
});

export const placePartsConfigSchema = z.object({
  stems: z.array(placeStemSchema).min(1),
  affixes: z.array(placeAffixSchema).min(1),
});

export type PlaceStem = z.infer<typeof placeStemSchema>;
export type PlaceAffix = z.infer<typeof placeAffixSchema>;
export type PlacePartsConfig = z.infer<typeof placePartsConfigSchema>;
