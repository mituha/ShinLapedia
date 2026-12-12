import { z } from 'zod';

/**
 * 世界観統制 ID 一覧（Single Source of Truth）
 * - 独立リポジトリを持つ世界観はリポジトリ名ベースのケバブケース
 * - 非公開リポジトリ名・内部パスは公開画面・レポートへ露出しない
 */
export const WORLD_IDS = [
  'dungeon-pedia',
  'danmas-game',
  'yousei-butai',
  'nekono-wanta',
  'unmemory-world-online',
  'millishira-trpg',
  'hello-world',
  'bungeibu',
  'common',
  'unknown',
] as const;

export type WorldId = (typeof WORLD_IDS)[number];

/**
 * 世界観 ID の公開表示名マップ
 */
export const WORLD_LABELS: Record<WorldId, string> = {
  'dungeon-pedia': 'ダンジョン辞典',
  'danmas-game': 'ダンマスゲーム',
  'yousei-butai': '妖精部隊',
  'nekono-wanta': '猫乃わん太',
  'unmemory-world-online': 'アンメモ',
  'millishira-trpg': 'ミリしらTRPG',
  'hello-world': 'ハローワールド',
  bungeibu: '文芸部',
  common: '共通',
  unknown: '未分類',
};

/**
 * 世界観 ID の Zod スキーマ
 */
export const worldIdSchema = z.enum(WORLD_IDS, {
  errorMap: () => ({
    message: `world は統制語彙（${WORLD_IDS.join(' / ')}）のいずれかを指定してください`,
  }),
});

/**
 * 記事用 world 配列スキーマ（1 件以上・重複なし）
 */
export const entryWorldArraySchema = z
  .array(worldIdSchema)
  .min(1, 'world を配列で指定する場合は 1 件以上必要です')
  .refine((arr) => new Set(arr).size === arr.length, {
    message: 'world 配列に重複した世界観 ID を指定することはできません',
  });

/**
 * 記事 frontmatter 用 world スキーマ（単一文字列または配列）
 */
export const entryWorldSchema = z.union([worldIdSchema, entryWorldArraySchema]);

export type EntryWorld = z.infer<typeof entryWorldSchema>;

/**
 * 記事の world（未指定・単一文字列・配列）を常に WorldId[] へ正規化する
 */
export function normalizeEntryWorlds(world: EntryWorld | undefined): WorldId[] {
  if (!world) return [];
  return Array.isArray(world) ? world : [world];
}

/**
 * 固有世界観（common / unknown 以外）かどうかを判定する
 */
export function isSpecificWorld(world: WorldId | undefined): world is Exclude<WorldId, 'common' | 'unknown'> {
  return world !== undefined && world !== 'common' && world !== 'unknown';
}
