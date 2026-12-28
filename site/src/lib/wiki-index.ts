import {
  ENTRY_CATEGORIES,
  getAltReadings,
  getEntryUpdatedAt,
  getPrimaryReading,
  type EntryCategory,
} from '../../../schema/entry.js';
import type { WikiEntry } from './wiki-data.js';

export const GOJUON_ROWS = [
  'あ',
  'か',
  'さ',
  'た',
  'な',
  'は',
  'ま',
  'や',
  'ら',
  'わ',
  'その他',
] as const;

export type GojuonRow = (typeof GOJUON_ROWS)[number];

export interface GojuonEntryItem {
  entry: WikiEntry;
  /** この五十音行での表示用読み（別読み経由の場合はその別読み） */
  displayReading: string;
  /** 別読み（2 番目以降の読み）経由での掲載かどうか */
  isAltReading: boolean;
}

export interface GojuonGroup {
  row: GojuonRow;
  entries: GojuonEntryItem[];
}

export interface CategoryGroup {
  category: EntryCategory;
  entries: WikiEntry[];
}

export interface TagGroup {
  tag: string;
  entries: WikiEntry[];
}

/**
 * カタカナをひらがなへ変換し、先頭文字から五十音行を判定する
 */
export function getGojuonRow(readingOrLemma: string): GojuonRow {
  const trimmed = readingOrLemma.normalize('NFKC').trim();
  if (!trimmed) return 'その他';

  const firstChar = trimmed[0];
  const code = firstChar.charCodeAt(0);
  // カタカナ (ァ-ヶ: 0x30A1-0x30F6) をひらがな (ぁ-ゖ: 0x3041-0x3096) へ変換
  const hira = code >= 0x30a1 && code <= 0x30f6 ? String.fromCharCode(code - 0x60) : firstChar;

  if (/[ぁ-おゔ]/.test(hira)) return 'あ';
  if (/[か-ご]/.test(hira)) return 'か';
  if (/[さ-ぞ]/.test(hira)) return 'さ';
  if (/[た-ど]/.test(hira)) return 'た';
  if (/[な-の]/.test(hira)) return 'な';
  if (/[は-ぽ]/.test(hira)) return 'は';
  if (/[ま-も]/.test(hira)) return 'ま';
  if (/[ゃ-よ]/.test(hira)) return 'や';
  if (/[ら-ろ]/.test(hira)) return 'ら';
  if (/[ゎ-ん]/.test(hira)) return 'わ';
  return 'その他';
}

/**
 * 記事一覧を五十音行（あ〜わ・その他）でグルーピングする
 * - 主読みの行へ通常掲載し、別読みが異なる行に属する場合は「別読み」として該当行にも掲載する
 * - 同一記事が同じ五十音行に重複掲載されないよう行単位で重複除外し、行内は表示読み順で整列する
 */
export function groupEntriesByGojuon(entries: WikiEntry[]): GojuonGroup[] {
  const map = new Map<GojuonRow, GojuonEntryItem[]>();
  for (const row of GOJUON_ROWS) {
    map.set(row, []);
  }
  for (const entry of entries) {
    const primaryReading = getPrimaryReading(entry.frontmatter, entry.body);
    const primaryKey = primaryReading || entry.frontmatter.lemma;
    const primaryRow = getGojuonRow(primaryKey);
    const usedRows = new Set<GojuonRow>([primaryRow]);

    map.get(primaryRow)?.push({
      entry,
      displayReading: primaryReading,
      isAltReading: false,
    });

    for (const alt of getAltReadings(entry.frontmatter, entry.body)) {
      const altRow = getGojuonRow(alt);
      if (usedRows.has(altRow)) continue;
      usedRows.add(altRow);
      map.get(altRow)?.push({
        entry,
        displayReading: alt,
        isAltReading: true,
      });
    }
  }
  return GOJUON_ROWS.map((row) => {
    const list = map.get(row) ?? [];
    list.sort((a, b) => {
      const keyA = (a.displayReading || a.entry.frontmatter.lemma).normalize('NFC');
      const keyB = (b.displayReading || b.entry.frontmatter.lemma).normalize('NFC');
      return keyA.localeCompare(keyB, 'ja') || a.entry.frontmatter.lemma.localeCompare(b.entry.frontmatter.lemma, 'ja');
    });
    return {
      row,
      entries: list,
    };
  });
}

/**
 * 記事一覧を統制カテゴリ別にグルーピングする
 * - 既定では記事が 1 件以上あるカテゴリのみ返す
 * - includeEmpty に指定されたカテゴリ（例: ['世界観']）は 0 件でも返す
 */
export function groupEntriesByCategory(
  entries: WikiEntry[],
  options?: { includeEmpty?: readonly EntryCategory[] },
): CategoryGroup[] {
  const map = new Map<EntryCategory, WikiEntry[]>();
  for (const entry of entries) {
    const cat = entry.frontmatter.category;
    const list = map.get(cat) ?? [];
    list.push(entry);
    map.set(cat, list);
  }

  const alwaysInclude = new Set<EntryCategory>(options?.includeEmpty ?? []);

  return ENTRY_CATEGORIES.filter(
    (cat) => (map.get(cat)?.length ?? 0) > 0 || alwaysInclude.has(cat),
  ).map((cat) => ({
    category: cat,
    entries: map.get(cat) ?? [],
  }));
}

/**
 * 記事一覧をタグ別にグルーピングする（件数降順、同数は日本語照合順）
 */
export function groupEntriesByTag(entries: WikiEntry[]): TagGroup[] {
  const map = new Map<string, WikiEntry[]>();
  for (const entry of entries) {
    for (const tag of entry.frontmatter.tags) {
      const list = map.get(tag) ?? [];
      list.push(entry);
      map.set(tag, list);
    }
  }

  return [...map.entries()]
    .map(([tag, list]) => ({ tag, entries: list }))
    .sort((a, b) => b.entries.length - a.entries.length || a.tag.localeCompare(b.tag, 'ja'));
}

/**
 * 更新日降順で最新記事一覧を返す
 */
export function getRecentEntries(entries: WikiEntry[], limit = 10): WikiEntry[] {
  return [...entries]
    .sort((a, b) => {
      const dateCmp = getEntryUpdatedAt(b.frontmatter).localeCompare(getEntryUpdatedAt(a.frontmatter));
      if (dateCmp !== 0) return dateCmp;
      const keyA = getPrimaryReading(a.frontmatter, a.body) || a.frontmatter.lemma;
      const keyB = getPrimaryReading(b.frontmatter, b.body) || b.frontmatter.lemma;
      return keyA.localeCompare(keyB, 'ja');
    })
    .slice(0, limit);
}
