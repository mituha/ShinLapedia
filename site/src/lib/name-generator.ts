import type {
  GivenNameRecord,
  NameGender,
  NameRecord,
  PlaceRecord,
  PlaceType,
  SurnameRecord,
} from '../../../schema/name.js';
import type { NameDataset } from './name-data.js';

export interface PersonCandidate {
  surname: SurnameRecord;
  givenName: GivenNameRecord;
}

export interface PersonFilter {
  gender?: NameGender | 'all';
  tags?: string[];
}

export interface PlaceFilter {
  placeType?: PlaceType | 'all';
  tags?: string[];
}

function normalizeForSearch(text: string): string {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\u30a1-\u30f6]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60));
}

function matchesAnyTag(recordTags: string[], selectedTags?: string[]): boolean {
  if (!selectedTags || selectedTags.length === 0) return true;
  return selectedTags.some((t) => recordTags.includes(t));
}

export function filterSurnames(surnames: SurnameRecord[], tags?: string[]): SurnameRecord[] {
  return surnames.filter((s) => matchesAnyTag(s.tags, tags));
}

export function filterGivenNames(givenNames: GivenNameRecord[], filter: PersonFilter): GivenNameRecord[] {
  return givenNames.filter((g) => {
    if (filter.gender && filter.gender !== 'all' && g.gender !== filter.gender) {
      return false;
    }
    return matchesAnyTag(g.tags, filter.tags);
  });
}

export function filterPlaces(places: PlaceRecord[], filter: PlaceFilter): PlaceRecord[] {
  return places.filter((p) => {
    if (filter.placeType && filter.placeType !== 'all' && p.place_type !== filter.placeType) {
      return false;
    }
    return matchesAnyTag(p.tags, filter.tags);
  });
}

export function pickRandom<T>(items: T[], rng: () => number = Math.random): T | null {
  if (items.length === 0) return null;
  const idx = Math.floor(rng() * items.length);
  return items[Math.min(idx, items.length - 1)] ?? null;
}

/**
 * 姓・名のロック状態を尊重しつつ、人名候補を 1 件生成する
 */
export function generatePerson(
  dataset: Pick<NameDataset, 'surnames' | 'givenNames'>,
  options: {
    filter?: PersonFilter;
    current?: PersonCandidate | null;
    lockSurname?: boolean;
    lockGivenName?: boolean;
    rng?: () => number;
  } = {},
): PersonCandidate | null {
  const { filter = {}, current = null, lockSurname = false, lockGivenName = false, rng = Math.random } =
    options;

  const surnamePool = filterSurnames(dataset.surnames, filter.tags);
  const givenPool = filterGivenNames(dataset.givenNames, filter);

  // タグ絞り込みで姓プールが空になった場合は全姓へフォールバック（名側だけでタグを満たせるようにする）
  const effectiveSurnames = surnamePool.length > 0 ? surnamePool : dataset.surnames;

  const surname =
    lockSurname && current ? current.surname : pickRandom(effectiveSurnames, rng);
  const givenName =
    lockGivenName && current ? current.givenName : pickRandom(givenPool, rng);

  if (!surname || !givenName) return null;
  return { surname, givenName };
}

/**
 * 姓・名・地名を横断検索する（表記・読み・タグ・メモ対象、ひらがな/カタカナ統一）
 */
export function searchNameRecords(
  dataset: Pick<NameDataset, 'surnames' | 'givenNames' | 'places'>,
  query: string,
  limit = 60,
): NameRecord[] {
  const q = normalizeForSearch(query.trim());
  if (!q) return [];

  const all: NameRecord[] = [...dataset.surnames, ...dataset.givenNames, ...dataset.places];
  const matched = all.filter((rec) => {
    const haystack = normalizeForSearch(
      `${rec.text} ${rec.reading} ${rec.tags.join(' ')} ${rec.note ?? ''}`,
    );
    return haystack.includes(q);
  });

  return matched.slice(0, limit);
}

/**
 * 人名候補のコピー用文字列を整形する
 */
export function formatPersonCopyText(
  candidate: PersonCandidate,
  withReading: boolean,
): string {
  const full = `${candidate.surname.text} ${candidate.givenName.text}`;
  if (!withReading) return full;
  return `${full}（${candidate.surname.reading} ${candidate.givenName.reading}）`;
}
