import { z } from 'zod';

/**
 * 人物記事フォーマット（docs/dev/09_人物記事フォーマット仕様.md）
 * - profile: 人物記事（category: 人物）の frontmatter に任意で持たせるプロフィール表データ
 * - relations: 関係リストの構造化データ（novelaidraw relation 記法と type 統制値を共有し、
 *   世界観ごとに集約すれば人物相関図 DSL へ機械変換できる形を保つ）
 */

/**
 * プロフィール項目（表示順・表示ラベル）
 * 値は自由表記を許す文字列中心（例: grade: 高校二年生）。aliases のみ文字列配列。
 */
export const PERSON_PROFILE_FIELDS = [
  'age',
  'grade',
  'birthday',
  'height',
  'species',
  'affiliation',
  'role',
  'appearance',
  'aliases',
] as const;

export type PersonProfileField = (typeof PERSON_PROFILE_FIELDS)[number];

export const PERSON_PROFILE_LABELS: Record<PersonProfileField, string> = {
  age: '年齢',
  grade: '学年',
  birthday: '誕生日',
  height: '身長',
  species: '種族',
  affiliation: '所属',
  role: '役割・肩書',
  appearance: '外見',
  aliases: '別名',
};

const profileTextSchema = z.string().min(1).optional();

export const personProfileSchema = z
  .object({
    age: profileTextSchema,
    grade: profileTextSchema,
    birthday: profileTextSchema,
    height: profileTextSchema,
    species: profileTextSchema,
    affiliation: profileTextSchema,
    role: profileTextSchema,
    appearance: profileTextSchema,
    aliases: z.array(z.string().min(1)).optional(),
  })
  .strict();

export type PersonProfile = z.infer<typeof personProfileSchema>;

/**
 * 関係 type 統制値（novelaidraw relation の関係属性 [type: "..."] と同一語彙）
 */
export const RELATION_TYPES = ['ally', 'family', 'trust', 'love', 'rival', 'hostile'] as const;

export type RelationType = (typeof RELATION_TYPES)[number];

export const RELATION_TYPE_LABELS: Record<RelationType, string> = {
  ally: '協力・同盟',
  family: '家族・血縁',
  trust: '信頼',
  love: '恋愛・好意',
  rival: 'ライバル・敵対',
  hostile: '敵意',
};

export const personRelationSchema = z
  .object({
    /** 相手の記事名（id / lemma）。未作成記事でも可 */
    target: z.string().min(1, 'relations[].target は必須です'),
    type: z
      .enum(RELATION_TYPES, {
        errorMap: () => ({
          message: `relations[].type は統制値（${RELATION_TYPES.join(' / ')}）のいずれかを指定してください`,
        }),
      })
      .optional(),
    /** 関係の説明（例: 命の恩人・チームメイト） */
    label: z.string().min(1).optional(),
    /** 自分から相手への呼び方（複数可） */
    call: z.array(z.string().min(1)).optional(),
    /** 相手から自分への呼ばれ方（複数可） */
    called: z.array(z.string().min(1)).optional(),
  })
  .strict();

export type PersonRelation = z.infer<typeof personRelationSchema>;

/**
 * プロフィール表の表示行（ラベル・値）を表示順に返す。未設定項目は除く。
 */
export function personProfileRows(
  profile: PersonProfile | undefined,
): Array<{ field: PersonProfileField; label: string; value: string }> {
  if (!profile) return [];
  const rows: Array<{ field: PersonProfileField; label: string; value: string }> = [];
  for (const field of PERSON_PROFILE_FIELDS) {
    const raw = profile[field];
    if (raw === undefined) continue;
    const value = Array.isArray(raw) ? raw.join('、') : raw;
    if (!value) continue;
    rows.push({ field, label: PERSON_PROFILE_LABELS[field], value });
  }
  return rows;
}
