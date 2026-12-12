import type {
  NameCulture,
  NameGender,
  NameRecord,
  PlaceAffix,
  PlacePartsConfig,
  PlaceStem,
  PlaceType,
} from '../../../schema/name.js';
import type {
  EnrichedGivenNameRecord,
  EnrichedNameRecord,
  EnrichedPlaceRecord,
  EnrichedSurnameRecord,
  NameDataset,
} from './name-data.js';

export type PersonCultureFilter = NameCulture | 'all' | 'ja-western-mix';
export type PlaceCultureFilter = NameCulture | 'all';
export type KanjiUsabilityFilter = 'all' | 'usable' | 'unusable';

export interface PersonCandidate {
  surname: EnrichedSurnameRecord;
  givenName: EnrichedGivenNameRecord;
}

export interface PersonFilter {
  culture?: PersonCultureFilter;
  gender?: NameGender | 'all';
  tags?: string[];
  kanjiUsability?: KanjiUsabilityFilter;
}

export interface PlaceFilter {
  culture?: PlaceCultureFilter;
  placeType?: PlaceType | 'all';
  tags?: string[];
}

export interface ComposedPlaceCandidate {
  stem: PlaceStem;
  affix: PlaceAffix;
  text: string;
  reading: string;
  culture: NameCulture;
  placeType: PlaceType;
  tags: string[];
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

function isJapaneseCulture(culture: NameCulture): boolean {
  return culture === 'ja-modern' || culture === 'ja-historical';
}

export function isWesternFullName(candidate: PersonCandidate): boolean {
  return (
    candidate.surname.culture === 'fantasy-western' &&
    candidate.givenName.culture === 'fantasy-western'
  );
}

/**
 * 漢字を含む表記かどうかを判定（カタカナのみの表記には冗長なルビを振らないため）
 */
export function needsRuby(text: string): boolean {
  return /[\u3400-\u9FFF\uF900-\uFAFF々ヶ〆]/u.test(text);
}

export function filterSurnames(
  surnames: EnrichedSurnameRecord[],
  tags?: string[],
  culture?: PersonCultureFilter,
  kanjiUsability?: KanjiUsabilityFilter,
): EnrichedSurnameRecord[] {
  return surnames.filter((s) => {
    if (culture === 'ja-western-mix') {
      if (!isJapaneseCulture(s.culture)) return false;
    } else if (culture && culture !== 'all' && s.culture !== culture) {
      return false;
    }
    if (kanjiUsability === 'usable' && s.kanjiUsability && !s.kanjiUsability.usable) {
      return false;
    }
    if (kanjiUsability === 'unusable' && (!s.kanjiUsability || s.kanjiUsability.usable)) {
      return false;
    }
    return matchesAnyTag(s.tags, tags);
  });
}

export function filterGivenNames(
  givenNames: EnrichedGivenNameRecord[],
  filter: PersonFilter,
): EnrichedGivenNameRecord[] {
  return givenNames.filter((g) => {
    if (filter.culture === 'ja-western-mix') {
      if (g.culture !== 'fantasy-western') return false;
    } else if (filter.culture && filter.culture !== 'all' && g.culture !== filter.culture) {
      return false;
    }
    if (filter.gender && filter.gender !== 'all' && g.gender !== filter.gender) {
      return false;
    }
    if (filter.kanjiUsability === 'usable' && g.kanjiUsability && !g.kanjiUsability.usable) {
      return false;
    }
    if (filter.kanjiUsability === 'unusable' && (!g.kanjiUsability || g.kanjiUsability.usable)) {
      return false;
    }
    return matchesAnyTag(g.tags, filter.tags);
  });
}

export function filterPlaces(
  places: EnrichedPlaceRecord[],
  filter: PlaceFilter,
): EnrichedPlaceRecord[] {
  return places.filter((p) => {
    if (filter.culture && filter.culture !== 'all' && p.culture !== filter.culture) {
      return false;
    }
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
 * 姓・名のロック状態と文化圏ルールを尊重しつつ、人名候補を 1 件生成する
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
  const {
    filter = {},
    current = null,
    lockSurname = false,
    lockGivenName = false,
    rng = Math.random,
  } = options;

  const culture = filter.culture ?? 'all';
  const kuFilter = filter.kanjiUsability ?? 'all';

  // 「使用不可の字を含む（創作向け）」指定時は、姓または名に使用不可の字を含む組み合わせを確実に抽選する
  if (kuFilter === 'unusable') {
    const unusableGivens = filterGivenNames(dataset.givenNames, { ...filter, kanjiUsability: 'unusable' });
    const unusableSurnames = filterSurnames(dataset.surnames, filter.tags, culture, 'unusable');
    const allGivens = filterGivenNames(dataset.givenNames, { ...filter, kanjiUsability: 'all' });
    const allSurnames = filterSurnames(dataset.surnames, filter.tags, culture, 'all');

    if (lockSurname && current) {
      const surnameIsUnusable = current.surname.kanjiUsability?.usable === false;
      const targetGivenPool = surnameIsUnusable ? allGivens : unusableGivens;
      const g = lockGivenName ? current.givenName : pickRandom(targetGivenPool, rng);
      if (!g) return null;
      if (!surnameIsUnusable && g.kanjiUsability?.usable !== false) return null;
      return { surname: current.surname, givenName: g };
    }
    if (lockGivenName && current) {
      const givenIsUnusable = current.givenName.kanjiUsability?.usable === false;
      const targetSurnamePool = givenIsUnusable ? allSurnames : unusableSurnames;
      const s = pickRandom(targetSurnamePool, rng);
      if (!s) return null;
      return { surname: s, givenName: current.givenName };
    }

    const validPairs: Array<() => PersonCandidate | null> = [];
    if (unusableGivens.length > 0) {
      validPairs.push(() => {
        const g = pickRandom(unusableGivens, rng);
        if (!g) return null;
        const sPool =
          culture === 'all'
            ? filterSurnames(dataset.surnames, filter.tags, g.culture, 'all')
            : allSurnames;
        const s = pickRandom(sPool.length > 0 ? sPool : dataset.surnames, rng);
        return s ? { surname: s, givenName: g } : null;
      });
    }
    if (unusableSurnames.length > 0) {
      validPairs.push(() => {
        const s = pickRandom(unusableSurnames, rng);
        if (!s) return null;
        const gPool =
          culture === 'all'
            ? filterGivenNames(dataset.givenNames, { ...filter, culture: s.culture, kanjiUsability: 'all' })
            : allGivens;
        const g = pickRandom(gPool.length > 0 ? gPool : dataset.givenNames, rng);
        return g ? { surname: s, givenName: g } : null;
      });
    }
    if (validPairs.length === 0) return null;
    const chosenBuilder = pickRandom(validPairs, rng);
    return chosenBuilder ? chosenBuilder() : null;
  }

  // 名ロック中で姓を振り直す場合、all モードでは既存名の文化圏に合わせる
  if (lockGivenName && !lockSurname && current && culture === 'all') {
    const targetCulture = current.givenName.culture;
    const sameCultureSurnames = filterSurnames(dataset.surnames, filter.tags, targetCulture, kuFilter);
    const fallbackSurnames = filterSurnames(dataset.surnames, undefined, targetCulture, kuFilter);
    const surname = pickRandom(
      sameCultureSurnames.length > 0 ? sameCultureSurnames : fallbackSurnames,
      rng,
    );
    return surname ? { surname, givenName: current.givenName } : null;
  }

  // 姓の決定
  let surname: EnrichedSurnameRecord | null;
  if (lockSurname && current) {
    surname = current.surname;
  } else {
    const surnamePool = filterSurnames(dataset.surnames, filter.tags, culture, kuFilter);
    const cultureOnlySurnames = filterSurnames(dataset.surnames, undefined, culture, kuFilter);
    const usableFallback =
      kuFilter === 'usable'
        ? filterSurnames(dataset.surnames, undefined, 'all', 'usable')
        : dataset.surnames;
    const effectiveSurnames =
      surnamePool.length > 0
        ? surnamePool
        : cultureOnlySurnames.length > 0
          ? cultureOnlySurnames
          : usableFallback;
    surname = pickRandom(effectiveSurnames, rng);
  }
  if (!surname) return null;

  // 名の決定（culture === 'all' の場合は姓と同じ文化圏から引いて意図しない混在を防ぐ）
  let givenName: EnrichedGivenNameRecord | null;
  if (lockGivenName && current) {
    givenName = current.givenName;
  } else {
    const effectiveGivenCulture: PersonCultureFilter =
      culture === 'all' ? surname.culture : culture;
    const givenPool = filterGivenNames(dataset.givenNames, {
      ...filter,
      culture: effectiveGivenCulture,
      kanjiUsability: kuFilter,
    });
    const fallbackGiven =
      givenPool.length > 0
        ? givenPool
        : filterGivenNames(dataset.givenNames, {
            gender: filter.gender,
            culture: effectiveGivenCulture,
            kanjiUsability: kuFilter,
          });
    givenName = pickRandom(fallbackGiven, rng);
  }

  if (!givenName) return null;
  return { surname, givenName };
}

/**
 * 語幹と接辞（接頭辞／接尾辞）を組み合わせて合成地名を 1 件生成する
 */
export function composePlace(stem: PlaceStem, affix: PlaceAffix): ComposedPlaceCandidate {
  const text = affix.position === 'prefix' ? `${affix.text}${stem.text}` : `${stem.text}${affix.text}`;
  const reading =
    affix.position === 'prefix' ? `${affix.reading}${stem.reading}` : `${stem.reading}${affix.reading}`;
  const tags = Array.from(new Set([...stem.tags, ...affix.tags]));

  return {
    stem,
    affix,
    text,
    reading,
    culture: stem.culture,
    placeType: affix.place_type,
    tags,
  };
}

/**
 * 地名パーツ辞書から語幹ロック・接辞ロックを尊重して合成地名を 1 件生成する
 */
export function generateComposedPlace(
  placeParts: PlacePartsConfig,
  options: {
    filter?: PlaceFilter;
    current?: ComposedPlaceCandidate | null;
    lockStem?: boolean;
    lockAffix?: boolean;
    rng?: () => number;
  } = {},
): ComposedPlaceCandidate | null {
  const {
    filter = {},
    current = null,
    lockStem = false,
    lockAffix = false,
    rng = Math.random,
  } = options;

  const culture = filter.culture ?? 'all';

  const filterStemsBy = (c: PlaceCultureFilter, tags?: string[]) =>
    placeParts.stems.filter((s) => {
      if (c !== 'all' && s.culture !== c) return false;
      return matchesAnyTag(s.tags, tags);
    });

  const filterAffixesBy = (c: PlaceCultureFilter, placeType?: PlaceType | 'all', tags?: string[]) =>
    placeParts.affixes.filter((a) => {
      if (c !== 'all' && a.culture !== c) return false;
      if (placeType && placeType !== 'all' && a.place_type !== placeType) return false;
      return matchesAnyTag(a.tags, tags);
    });

  // 接辞ロック中で語幹を振り直す場合、all モードでは既存接辞と同じ文化圏の語幹から引く
  if (lockAffix && !lockStem && current && culture === 'all') {
    const targetCulture = current.affix.culture;
    const stemPool = filterStemsBy(targetCulture, filter.tags);
    const fallbackStems = filterStemsBy(targetCulture);
    const stem = pickRandom(stemPool.length > 0 ? stemPool : fallbackStems, rng);
    return stem ? composePlace(stem, current.affix) : null;
  }

  let stem: PlaceStem | null;
  if (lockStem && current) {
    stem = current.stem;
  } else {
    const stemPool = filterStemsBy(culture, filter.tags);
    const cultureStems = filterStemsBy(culture);
    stem = pickRandom(stemPool.length > 0 ? stemPool : cultureStems, rng);
  }
  if (!stem) return null;

  let affix: PlaceAffix | null;
  if (lockAffix && current) {
    affix = current.affix;
  } else {
    const targetCulture: PlaceCultureFilter = culture === 'all' ? stem.culture : culture;
    const affixPool = filterAffixesBy(targetCulture, filter.placeType, filter.tags);
    const typeOnlyAffixes = filterAffixesBy(targetCulture, filter.placeType);
    const cultureAffixes = filterAffixesBy(targetCulture);
    affix = pickRandom(
      affixPool.length > 0
        ? affixPool
        : typeOnlyAffixes.length > 0
          ? typeOnlyAffixes
          : cultureAffixes,
      rng,
    );
  }
  if (!affix) return null;

  return composePlace(stem, affix);
}

/**
 * 姓・名・地名を横断検索する（表記・読み・タグ・メモ対象、ひらがな/カタカナ統一）
 */
export function searchNameRecords(
  dataset: Pick<NameDataset, 'surnames' | 'givenNames' | 'places'>,
  query: string,
  limit = 60,
  culture: PlaceCultureFilter = 'all',
): EnrichedNameRecord[] {
  const q = normalizeForSearch(query.trim());
  if (!q) return [];

  const all: EnrichedNameRecord[] = [...dataset.surnames, ...dataset.givenNames, ...dataset.places];
  const matched = all.filter((rec) => {
    if (culture !== 'all' && rec.culture !== culture) return false;
    const haystack = normalizeForSearch(
      `${rec.text} ${rec.reading} ${rec.tags.join(' ')} ${rec.note ?? ''}`,
    );
    return haystack.includes(q);
  });

  return matched.slice(0, limit);
}

export type CopyFormat = 'kakuyomu' | 'plain' | 'reading';

/**
 * カクヨム記法のルビ付き文字列（パイプあり）へ整形する
 * 漢字を含まないカナ表記には冗長なルビを付けない
 */
export function formatKakuyomuRuby(text: string, reading: string): string {
  if (!reading || !needsRuby(text)) return text;
  return `|${text}《${reading}》`;
}

/**
 * 人名候補のコピー用文字列を整形する（既定: カクヨム記法ルビ）
 * - 異世界・西洋風同士: 名・姓（中黒区切り）
 * - 和風系および和風姓×西洋名: 姓 名（半角スペース区切り）
 */
export function formatPersonCopyText(
  candidate: PersonCandidate,
  format: CopyFormat = 'kakuyomu',
): string {
  if (isWesternFullName(candidate)) {
    if (format === 'kakuyomu') {
      return `${formatKakuyomuRuby(candidate.givenName.text, candidate.givenName.reading)}・${formatKakuyomuRuby(candidate.surname.text, candidate.surname.reading)}`;
    }
    const full = `${candidate.givenName.text}・${candidate.surname.text}`;
    if (format === 'reading') {
      return `${full}（${candidate.givenName.reading}・${candidate.surname.reading}）`;
    }
    return full;
  }

  if (format === 'kakuyomu') {
    return `${formatKakuyomuRuby(candidate.surname.text, candidate.surname.reading)} ${formatKakuyomuRuby(candidate.givenName.text, candidate.givenName.reading)}`;
  }
  const full = `${candidate.surname.text} ${candidate.givenName.text}`;
  if (format === 'reading') {
    return `${full}（${candidate.surname.reading} ${candidate.givenName.reading}）`;
  }
  return full;
}

/**
 * 地名・単体レコード（合成地名含む）のコピー用文字列を整形する（既定: カクヨム記法ルビ）
 */
export function formatSingleCopyText(
  record: Pick<NameRecord, 'text' | 'reading'>,
  format: CopyFormat = 'kakuyomu',
): string {
  if (format === 'kakuyomu') {
    return formatKakuyomuRuby(record.text, record.reading);
  }
  if (format === 'reading') {
    return `${record.text}（${record.reading}）`;
  }
  return record.text;
}

/**
 * 単体の表記が公開 Wiki 記事（完全一致 → 記事 synonyms 一致）に該当するか判定し、正規記事 ID を返す
 * ※読み一致は誤爆防止のため表示には使用しない
 */
export function findMatchingWikiId(
  text: string,
  wikiEntryIds: ReadonlySet<string>,
  wikiAliasMap?: ReadonlyMap<string, string>,
): string | null {
  const norm = text.normalize('NFC').trim();
  if (wikiEntryIds.has(norm)) return norm;
  if (wikiAliasMap) {
    const aliasTarget = wikiAliasMap.get(norm);
    if (aliasTarget && wikiEntryIds.has(aliasTarget)) {
      return aliasTarget;
    }
  }
  return null;
}

/**
 * 人名候補と一致する公開 Wiki 記事 ID 一覧を優先順位順に返す
 * 1. フルネーム完全一致
 * 2. 姓／名の完全一致
 * 3. 公開記事の synonyms との一致
 */
export function findMatchingWikiIdsForPerson(
  candidate: PersonCandidate,
  wikiEntryIds: ReadonlySet<string>,
  wikiAliasMap?: ReadonlyMap<string, string>,
): string[] {
  const fullNameTries = [
    `${candidate.givenName.text}・${candidate.surname.text}`,
    `${candidate.surname.text}${candidate.givenName.text}`,
    `${candidate.surname.text}・${candidate.givenName.text}`,
  ];
  const partTries = [candidate.surname.text, candidate.givenName.text];

  const matched: string[] = [];
  const pushUnique = (id: string | null) => {
    if (id && !matched.includes(id)) {
      matched.push(id);
    }
  };

  // 1. フルネーム完全一致
  for (const t of fullNameTries) {
    pushUnique(findMatchingWikiId(t, wikiEntryIds));
  }
  // 2. 姓／名の完全一致
  for (const t of partTries) {
    pushUnique(findMatchingWikiId(t, wikiEntryIds));
  }
  // 3. 記事 synonyms との一致（フルネーム → 姓／名）
  if (wikiAliasMap) {
    for (const t of [...fullNameTries, ...partTries]) {
      const norm = t.normalize('NFC').trim();
      const aliasTarget = wikiAliasMap.get(norm);
      if (aliasTarget && wikiEntryIds.has(aliasTarget)) {
        pushUnique(aliasTarget);
      }
    }
  }

  return matched;
}
