export interface DailyEntryLink {
  id: string;
  lemma: string;
}

export interface DailyEntryWorldBadge {
  id: string;
  label: string;
  entryId?: string;
}

export interface DailyEntryItem {
  id: string;
  lemma: string;
  reading: string;
  altReadings?: string[];
  category: string;
  worlds: DailyEntryWorldBadge[];
  synonyms: string[];
  excerpt: string;
  relatedLinks: DailyEntryLink[];
  backlinks: DailyEntryLink[];
  backlinkCount: number;
  commentCount: number;
  hints: string[];
}

export interface PickDailyEntryOptions {
  /** 指定すると該当カテゴリのみから選定（将来の「今日の人物」等への拡張用） */
  category?: string;
  /** ハッシュのスコープキー。未指定時は category があれば `category:<cat>`、なければ `all` */
  scopeKey?: string;
}

const JST_OFFSET_MS = 9 * 60 * 60 * 1000;

/**
 * 指定日時（既定: 現在時刻）を JST（UTC+9）の `YYYY-MM-DD` 文字列へ変換する。
 * 実行環境のローカルタイムゾーンに依存しない。
 */
export function getJstDateKey(date: Date = new Date()): string {
  const jst = new Date(date.getTime() + JST_OFFSET_MS);
  const year = jst.getUTCFullYear();
  const month = String(jst.getUTCMonth() + 1).padStart(2, '0');
  const day = String(jst.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * 決定的な 32bit FNV-1a ハッシュ（符号なし整数）
 */
export function fnv1a32(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    // 16bit コード単位を上位・下位バイトに分解して日本語文字の分布を良くする
    hash ^= code & 0xff;
    hash = Math.imul(hash, 0x01000193);
    if (code > 0xff) {
      hash ^= (code >>> 8) & 0xff;
      hash = Math.imul(hash, 0x01000193);
    }
  }
  return hash >>> 0;
}

/**
 * Rendezvous Hashing（最高ランダム重み法）により、日付ごとの項目を決定的に 1 件選定する。
 *
 * - 記事一覧の並び順に依存しない
 * - 同日中に記事が追加されても、既存記事の選定結果がほぼ変わらない
 * - `category` / `scopeKey` を変えることで将来のカテゴリ別日替わりへそのまま再利用可能
 */
export function pickDailyEntry<T extends { id: string; category?: string }>(
  items: readonly T[],
  dateKey: string,
  options: PickDailyEntryOptions = {},
): T | null {
  const candidates = options.category
    ? items.filter((item) => item.category === options.category)
    : items;

  if (candidates.length === 0) return null;

  const scope = options.scopeKey ?? (options.category ? `category:${options.category}` : 'all');
  let bestItem: T | null = null;
  let bestScore = -1;

  for (const item of candidates) {
    const score = fnv1a32(`${dateKey}:${scope}:${item.id}`);
    if (
      bestItem === null ||
      score > bestScore ||
      (score === bestScore && item.id.localeCompare(bestItem.id, 'ja') < 0)
    ) {
      bestScore = score;
      bestItem = item;
    }
  }

  return bestItem;
}

/**
 * 指定された ID（現在表示中の記事）を除いてランダムに 1 件選定する。
 * 候補が 1 件のみの場合はその項目を返す。
 */
export function pickRandomEntry<T extends { id: string }>(
  items: readonly T[],
  excludeId?: string,
  rng: () => number = Math.random,
): T | null {
  if (items.length === 0) return null;
  if (items.length === 1) return items[0];

  const pool = excludeId ? items.filter((item) => item.id !== excludeId) : items;
  const targetPool = pool.length > 0 ? pool : items;
  const raw = rng();
  const clamped = Number.isFinite(raw) ? Math.min(Math.max(raw, 0), 0.9999999999) : 0;
  const idx = Math.floor(clamped * targetPool.length);
  return targetPool[idx] ?? targetPool[0];
}
