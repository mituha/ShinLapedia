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
export type PlaceMode = 'both' | 'registered' | 'compose';

export interface PersonCandidate {
  surname: EnrichedSurnameRecord;
  givenName: EnrichedGivenNameRecord;
}

export interface PersonFilter {
  culture?: PersonCultureFilter;
  gender?: NameGender | 'all';
  tags?: string[];
  /** 戸籍の「名」に使える漢字かどうかの絞り込み（名のみに適用） */
  kanjiUsability?: KanjiUsabilityFilter;
}

export interface PlaceFilter {
  culture?: PlaceCultureFilter;
  placeType?: PlaceType | 'all';
  /** 接辞指定キー（例: "suffix:市" / "prefix:王都" / "all"） */
  affixKey?: string | 'all';
  tags?: string[];
}

export interface AffixOption {
  /** 一意キー（`${position}:${text}`） */
  key: string;
  text: string;
  position: 'prefix' | 'suffix';
  /** 利用者向けラベル（例: "市（接尾辞）" / "王都（接頭辞）"） */
  label: string;
}

export interface ComposedPlaceCandidate {
  stem: PlaceStem;
  affix: PlaceAffix;
  /** 生成時に選択された接辞の読み（reading または reading_variants のいずれか） */
  affixReading: string;
  text: string;
  reading: string;
  culture: NameCulture;
  placeType: PlaceType;
  tags: string[];
  /** タグ条件を緩めて生成された場合 true */
  relaxedTags?: boolean;
}

export type GeneratedPlaceCandidate =
  | {
      source: 'registered';
      record: EnrichedPlaceRecord;
      text: string;
      reading: string;
      culture: NameCulture;
      placeType: PlaceType;
      tags: string[];
      note: string;
      isRegisteredMatch: true;
      matchedRegisteredId: string;
      relaxedTags?: boolean;
    }
  | {
      source: 'composed';
      composed: ComposedPlaceCandidate;
      text: string;
      reading: string;
      culture: NameCulture;
      placeType: PlaceType;
      tags: string[];
      note: string;
      /** 合成結果が登録地名と完全一致した場合 true */
      isRegisteredMatch: boolean;
      matchedRegisteredId?: string;
      relaxedTags?: boolean;
    };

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

function matchesGivenKanjiFilter(
  givenName: EnrichedGivenNameRecord,
  kanjiUsability?: KanjiUsabilityFilter,
): boolean {
  if (!kanjiUsability || kanjiUsability === 'all') return true;
  if (kanjiUsability === 'usable') {
    return givenName.kanjiUsability ? givenName.kanjiUsability.usable : true;
  }
  return Boolean(givenName.kanjiUsability && !givenName.kanjiUsability.usable);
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

export function makeAffixKey(position: 'prefix' | 'suffix', text: string): string {
  return `${position}:${text}`;
}

export function parseAffixKey(
  affixKey?: string | 'all',
): { position: 'prefix' | 'suffix'; text: string } | null {
  if (!affixKey || affixKey === 'all') return null;
  const idx = affixKey.indexOf(':');
  if (idx <= 0) return null;
  const pos = affixKey.slice(0, idx);
  const text = affixKey.slice(idx + 1);
  if ((pos !== 'prefix' && pos !== 'suffix') || !text) return null;
  return { position: pos, text };
}

/**
 * 姓を文化圏・タグで絞り込む（戸籍の名漢字判定は姓には適用しない）
 */
export function filterSurnames(
  surnames: EnrichedSurnameRecord[],
  tags?: string[],
  culture?: PersonCultureFilter,
): EnrichedSurnameRecord[] {
  return surnames.filter((s) => {
    if (culture === 'ja-western-mix') {
      if (!isJapaneseCulture(s.culture)) return false;
    } else if (culture && culture !== 'all' && s.culture !== culture) {
      return false;
    }
    return matchesAnyTag(s.tags, tags);
  });
}

/**
 * 名を文化圏・性別・戸籍の名漢字判定・タグで絞り込む
 */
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
    if (!matchesGivenKanjiFilter(g, filter.kanjiUsability)) {
      return false;
    }
    return matchesAnyTag(g.tags, filter.tags);
  });
}

/**
 * 登録地名を文化圏・種別・接辞指定・タグで絞り込む
 */
export function filterPlaces(
  places: EnrichedPlaceRecord[],
  filter: PlaceFilter,
): EnrichedPlaceRecord[] {
  const parsedAffix = parseAffixKey(filter.affixKey);
  return places.filter((p) => {
    if (filter.culture && filter.culture !== 'all' && p.culture !== filter.culture) {
      return false;
    }
    if (filter.placeType && filter.placeType !== 'all' && p.place_type !== filter.placeType) {
      return false;
    }
    if (parsedAffix) {
      if (parsedAffix.position === 'prefix') {
        if (!p.text.startsWith(parsedAffix.text)) return false;
      } else {
        if (!p.text.endsWith(parsedAffix.text)) return false;
      }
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
 * 姓・名のロック状態・文化圏ルール・戸籍の名漢字フィルタ（名のみ）を尊重して人名候補を 1 件生成する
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

  // 名ロック中の場合、固定中の名が戸籍の名漢字条件を満たしている必要がある
  if (lockGivenName && current) {
    if (!matchesGivenKanjiFilter(current.givenName, kuFilter)) {
      return null;
    }
    if (lockSurname) {
      return current;
    }
    const targetCulture: PersonCultureFilter =
      culture === 'all' ? current.givenName.culture : culture;
    const sameCultureSurnames = filterSurnames(dataset.surnames, filter.tags, targetCulture);
    const fallbackSurnames = filterSurnames(dataset.surnames, undefined, targetCulture);
    const surname = pickRandom(
      sameCultureSurnames.length > 0 ? sameCultureSurnames : fallbackSurnames,
      rng,
    );
    return surname ? { surname, givenName: current.givenName } : null;
  }

  // 姓ロック中で名だけ振り直す場合
  if (lockSurname && current) {
    const effectiveGivenCulture: PersonCultureFilter =
      culture === 'all' ? current.surname.culture : culture;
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
    const givenName = pickRandom(fallbackGiven, rng);
    return givenName ? { surname: current.surname, givenName } : null;
  }

  // 両方ランダム生成: 名の戸籍条件を満たす候補がある文化圏を優先して確実に抽選する
  if (culture === 'all') {
    const matchingGivens = filterGivenNames(dataset.givenNames, {
      ...filter,
      culture: 'all',
      kanjiUsability: kuFilter,
    });
    const relaxedGivens =
      matchingGivens.length > 0
        ? matchingGivens
        : filterGivenNames(dataset.givenNames, {
            gender: filter.gender,
            culture: 'all',
            kanjiUsability: kuFilter,
          });
    if (relaxedGivens.length === 0) return null;

    const validCultures = new Set<NameCulture>(relaxedGivens.map((g) => g.culture));
    const surnamePool = filterSurnames(dataset.surnames, filter.tags, 'all').filter((s) =>
      validCultures.has(s.culture),
    );
    const fallbackSurnames = dataset.surnames.filter((s) => validCultures.has(s.culture));
    const surname = pickRandom(
      surnamePool.length > 0 ? surnamePool : fallbackSurnames,
      rng,
    );
    if (!surname) return null;

    const givenByTag = filterGivenNames(dataset.givenNames, {
      ...filter,
      culture: surname.culture,
      kanjiUsability: kuFilter,
    });
    const givenFallback =
      givenByTag.length > 0
        ? givenByTag
        : filterGivenNames(dataset.givenNames, {
            gender: filter.gender,
            culture: surname.culture,
            kanjiUsability: kuFilter,
          });
    const givenName = pickRandom(givenFallback, rng);
    return givenName ? { surname, givenName } : null;
  }

  // 文化圏指定あり（ja-modern / fantasy-western / ja-historical / ja-western-mix）
  const surnamePool = filterSurnames(dataset.surnames, filter.tags, culture);
  const cultureOnlySurnames = filterSurnames(dataset.surnames, undefined, culture);
  const surname = pickRandom(
    surnamePool.length > 0 ? surnamePool : cultureOnlySurnames,
    rng,
  );
  if (!surname) return null;

  const givenPool = filterGivenNames(dataset.givenNames, {
    ...filter,
    culture,
    kanjiUsability: kuFilter,
  });
  const fallbackGiven =
    givenPool.length > 0
      ? givenPool
      : filterGivenNames(dataset.givenNames, {
          gender: filter.gender,
          culture,
          kanjiUsability: kuFilter,
        });
  const givenName = pickRandom(fallbackGiven, rng);
  if (!givenName) return null;
  return { surname, givenName };
}

/**
 * 語幹と接辞の相性・一般重複禁止ルールを判定する
 */
export function isStemCompatibleWithAffix(stem: PlaceStem, affix: PlaceAffix): boolean {
  if (stem.culture !== affix.culture) return false;

  // 末尾／先頭重複禁止の一般ルール（例: 星見×見、霧島×島 等）
  const stemChars = Array.from(stem.text);
  const affixChars = Array.from(affix.text);
  if (stemChars.length === 0 || affixChars.length === 0) return false;

  if (affix.position === 'suffix') {
    if (stem.text.endsWith(affix.text)) return false;
    if (stemChars[stemChars.length - 1] === affixChars[0]) return false;
  } else {
    if (stem.text.startsWith(affix.text)) return false;
    if (affixChars[affixChars.length - 1] === stemChars[0]) return false;
  }

  // 語幹文字数制限
  if (affix.min_stem_length !== undefined && stemChars.length < affix.min_stem_length) {
    return false;
  }
  if (affix.max_stem_length !== undefined && stemChars.length > affix.max_stem_length) {
    return false;
  }

  // 除外語幹タグ
  const excluded = affix.excluded_stem_tags ?? [];
  if (excluded.length > 0 && excluded.some((t) => stem.tags.includes(t))) {
    return false;
  }

  // 必須語幹タグ（いずれか 1 つ以上）
  const required = affix.required_stem_tags ?? [];
  if (required.length > 0 && !required.some((t) => stem.tags.includes(t))) {
    return false;
  }

  return true;
}

/**
 * 接辞の主読みまたは reading_variants から読みを決定論的に選ぶ
 */
export function pickAffixReading(affix: PlaceAffix, rng: () => number = Math.random): string {
  const variants = affix.reading_variants ?? [];
  if (variants.length === 0) return affix.reading;

  // 主読みを優先（65%）しつつ、残り 35% で reading_variants を均等選択
  const r = rng();
  if (r < 0.65) {
    return affix.reading;
  }
  const normalized = (r - 0.65) / 0.35;
  const idx = Math.min(Math.floor(normalized * variants.length), variants.length - 1);
  return variants[idx] ?? affix.reading;
}

/**
 * 文化圏・種別に連動する接辞選択肢一覧を返す（同じ表記＋位置は 1 つにまとめる）
 */
export function getAvailableAffixOptions(
  placeParts: PlacePartsConfig,
  filter: { culture?: PlaceCultureFilter; placeType?: PlaceType | 'all' } = {},
): AffixOption[] {
  const seen = new Set<string>();
  const options: AffixOption[] = [];

  for (const af of placeParts.affixes) {
    if (filter.culture && filter.culture !== 'all' && af.culture !== filter.culture) continue;
    if (filter.placeType && filter.placeType !== 'all' && af.place_type !== filter.placeType) {
      continue;
    }
    const key = makeAffixKey(af.position, af.text);
    if (seen.has(key)) continue;
    seen.add(key);
    options.push({
      key,
      text: af.text,
      position: af.position,
      label: `${af.text}（${af.position === 'prefix' ? '接頭辞' : '接尾辞'}）`,
    });
  }

  return options;
}

/**
 * 語幹と接辞（接頭辞／接尾辞）を組み合わせて合成地名を 1 件生成する
 */
export function composePlace(
  stem: PlaceStem,
  affix: PlaceAffix,
  options: { rng?: () => number; affixReading?: string; relaxedTags?: boolean } = {},
): ComposedPlaceCandidate {
  const affixReading = options.affixReading ?? pickAffixReading(affix, options.rng);
  const text = affix.position === 'prefix' ? `${affix.text}${stem.text}` : `${stem.text}${affix.text}`;
  const reading =
    affix.position === 'prefix' ? `${affixReading}${stem.reading}` : `${stem.reading}${affixReading}`;
  const tags = Array.from(new Set([...stem.tags, ...affix.tags]));

  return {
    stem,
    affix,
    affixReading,
    text,
    reading,
    culture: stem.culture,
    placeType: affix.place_type,
    tags,
    ...(options.relaxedTags ? { relaxedTags: true } : {}),
  };
}

function collectCompatiblePlacePairs(
  placeParts: PlacePartsConfig,
  options: {
    filter?: PlaceFilter;
    current?: ComposedPlaceCandidate | null;
    lockStem?: boolean;
    lockAffix?: boolean;
    ignoreTags?: boolean;
  },
): Array<{ stem: PlaceStem; affix: PlaceAffix }> {
  const { filter = {}, current = null, lockStem = false, lockAffix = false, ignoreTags = false } = options;
  const culture = filter.culture ?? 'all';
  const placeType = filter.placeType ?? 'all';
  const parsedAffix = parseAffixKey(filter.affixKey);
  const tags = ignoreTags ? undefined : filter.tags;

  const candidateStems: PlaceStem[] =
    lockStem && current
      ? [current.stem]
      : placeParts.stems.filter((s) => culture === 'all' || s.culture === culture);

  const candidateAffixes: PlaceAffix[] =
    lockAffix && current
      ? [current.affix]
      : placeParts.affixes.filter((a) => {
          if (culture !== 'all' && a.culture !== culture) return false;
          if (placeType !== 'all' && a.place_type !== placeType) return false;
          if (parsedAffix) {
            if (a.position !== parsedAffix.position || a.text !== parsedAffix.text) return false;
          }
          return true;
        });

  const pairs: Array<{ stem: PlaceStem; affix: PlaceAffix }> = [];
  for (const stem of candidateStems) {
    if (culture !== 'all' && stem.culture !== culture) continue;
    for (const affix of candidateAffixes) {
      if (culture !== 'all' && affix.culture !== culture) continue;
      if (placeType !== 'all' && affix.place_type !== placeType) continue;
      if (parsedAffix && (affix.position !== parsedAffix.position || affix.text !== parsedAffix.text)) {
        continue;
      }
      if (!isStemCompatibleWithAffix(stem, affix)) continue;

      if (tags && tags.length > 0) {
        const combinedTags = [...stem.tags, ...affix.tags];
        if (!matchesAnyTag(combinedTags, tags)) continue;
      }
      pairs.push({ stem, affix });
    }
  }
  return pairs;
}

/**
 * 地名パーツ辞書から条件・相性・ロックを厳守して合成地名を 1 件生成する
 * - 文化圏・種別・接辞・相性条件は厳守（別文化圏・別種別へ黙ってフォールバックしない）
 * - タグ条件のみ候補 0 件時に緩和を許容し relaxedTags: true を付与する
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
  const { filter = {}, current = null, lockStem = false, lockAffix = false, rng = Math.random } = options;

  let pairs = collectCompatiblePlacePairs(placeParts, {
    filter,
    current,
    lockStem,
    lockAffix,
    ignoreTags: false,
  });
  let relaxedTags = false;

  if (pairs.length === 0 && filter.tags && filter.tags.length > 0) {
    pairs = collectCompatiblePlacePairs(placeParts, {
      filter,
      current,
      lockStem,
      lockAffix,
      ignoreTags: true,
    });
    relaxedTags = pairs.length > 0;
  }

  const chosen = pickRandom(pairs, rng);
  if (!chosen) return null;

  return composePlace(chosen.stem, chosen.affix, { rng, relaxedTags });
}

function toRegisteredGeneratedPlace(
  record: EnrichedPlaceRecord,
  relaxedTags = false,
): GeneratedPlaceCandidate {
  return {
    source: 'registered',
    record,
    text: record.text,
    reading: record.reading,
    culture: record.culture,
    placeType: record.place_type,
    tags: record.tags,
    note: record.note,
    isRegisteredMatch: true,
    matchedRegisteredId: record.id,
    ...(relaxedTags ? { relaxedTags: true } : {}),
  };
}

function toComposedGeneratedPlace(
  composed: ComposedPlaceCandidate,
  registeredByText: ReadonlyMap<string, EnrichedPlaceRecord>,
): GeneratedPlaceCandidate {
  const matched = registeredByText.get(composed.text);
  return {
    source: 'composed',
    composed,
    text: composed.text,
    reading: composed.reading,
    culture: composed.culture,
    placeType: composed.placeType,
    tags: composed.tags,
    note: composed.stem.note,
    isRegisteredMatch: Boolean(matched),
    ...(matched ? { matchedRegisteredId: matched.id } : {}),
    ...(composed.relaxedTags ? { relaxedTags: true } : {}),
  };
}

function getRegisteredPoolWithTagFallback(
  places: EnrichedPlaceRecord[],
  filter: PlaceFilter,
): { pool: EnrichedPlaceRecord[]; relaxedTags: boolean } {
  const strict = filterPlaces(places, filter);
  if (strict.length > 0 || !filter.tags || filter.tags.length === 0) {
    return { pool: strict, relaxedTags: false };
  }
  const relaxed = filterPlaces(places, { ...filter, tags: undefined });
  return { pool: relaxed, relaxedTags: relaxed.length > 0 };
}

/**
 * 3 モード（both / registered / compose）対応の地名ランダム生成（1 件）
 * - both モードで両方に候補がある場合は登録地名 50% / 合成地名 50% で出典を先に決定する
 */
export function generatePlace(
  dataset: Pick<NameDataset, 'places' | 'placeParts'>,
  options: {
    mode?: PlaceMode;
    filter?: PlaceFilter;
    currentComposed?: ComposedPlaceCandidate | null;
    lockStem?: boolean;
    lockAffix?: boolean;
    rng?: () => number;
  } = {},
): GeneratedPlaceCandidate | null {
  const {
    mode = 'both',
    filter = {},
    currentComposed = null,
    lockStem = false,
    lockAffix = false,
    rng = Math.random,
  } = options;

  const registeredByText = new Map<string, EnrichedPlaceRecord>(
    dataset.places.map((p) => [p.text, p]),
  );

  // 合成地名ロック中は compose として生成する
  if ((lockStem || lockAffix) && currentComposed && mode !== 'registered') {
    if (!dataset.placeParts) return null;
    const composed = generateComposedPlace(dataset.placeParts, {
      filter,
      current: currentComposed,
      lockStem,
      lockAffix,
      rng,
    });
    return composed ? toComposedGeneratedPlace(composed, registeredByText) : null;
  }

  if (mode === 'registered') {
    const { pool, relaxedTags } = getRegisteredPoolWithTagFallback(dataset.places, filter);
    const picked = pickRandom(pool, rng);
    return picked ? toRegisteredGeneratedPlace(picked, relaxedTags) : null;
  }

  if (mode === 'compose') {
    if (!dataset.placeParts) return null;
    const composed = generateComposedPlace(dataset.placeParts, { filter, rng });
    return composed ? toComposedGeneratedPlace(composed, registeredByText) : null;
  }

  // mode === 'both'
  const regResult = getRegisteredPoolWithTagFallback(dataset.places, filter);
  const canRegistered = regResult.pool.length > 0;
  const canComposed = Boolean(
    dataset.placeParts &&
      (collectCompatiblePlacePairs(dataset.placeParts, { filter, ignoreTags: false }).length > 0 ||
        (filter.tags &&
          filter.tags.length > 0 &&
          collectCompatiblePlacePairs(dataset.placeParts, { filter, ignoreTags: true }).length > 0)),
  );

  if (!canRegistered && !canComposed) return null;
  if (canRegistered && !canComposed) {
    const picked = pickRandom(regResult.pool, rng);
    return picked ? toRegisteredGeneratedPlace(picked, regResult.relaxedTags) : null;
  }
  if (!canRegistered && canComposed && dataset.placeParts) {
    const composed = generateComposedPlace(dataset.placeParts, { filter, rng });
    return composed ? toComposedGeneratedPlace(composed, registeredByText) : null;
  }

  // 両方に候補がある場合は 50:50 で出典を先に決定
  if (rng() < 0.5) {
    const picked = pickRandom(regResult.pool, rng);
    return picked ? toRegisteredGeneratedPlace(picked, regResult.relaxedTags) : null;
  }
  const composed = generateComposedPlace(dataset.placeParts!, { filter, rng });
  return composed ? toComposedGeneratedPlace(composed, registeredByText) : null;
}

/**
 * 3 モード対応の地名候補一括生成（既定 5 件・重複なし）
 * - both モードで両方に候補がある場合は可能な範囲で登録地名と合成地名を混ぜる
 */
export function generatePlaceBatch(
  dataset: Pick<NameDataset, 'places' | 'placeParts'>,
  options: {
    mode?: PlaceMode;
    filter?: PlaceFilter;
    currentComposed?: ComposedPlaceCandidate | null;
    lockStem?: boolean;
    lockAffix?: boolean;
    count?: number;
    rng?: () => number;
  } = {},
): GeneratedPlaceCandidate[] {
  const {
    mode = 'both',
    filter = {},
    currentComposed = null,
    lockStem = false,
    lockAffix = false,
    count = 5,
    rng = Math.random,
  } = options;

  const registeredByText = new Map<string, EnrichedPlaceRecord>(
    dataset.places.map((p) => [p.text, p]),
  );

  const results: GeneratedPlaceCandidate[] = [];
  const seen = new Set<string>();
  const tryPush = (cand: GeneratedPlaceCandidate | null): boolean => {
    if (!cand) return false;
    const key = `${cand.text}|${cand.reading}`;
    if (seen.has(key)) return false;
    seen.add(key);
    results.push(cand);
    return true;
  };

  if (mode === 'registered' || mode === 'compose' || ((lockStem || lockAffix) && currentComposed)) {
    const maxAttempts = count * 12;
    for (let i = 0; i < maxAttempts && results.length < count; i++) {
      tryPush(
        generatePlace(dataset, {
          mode,
          filter,
          currentComposed,
          lockStem,
          lockAffix,
          rng,
        }),
      );
    }
    return results;
  }

  // mode === 'both': 登録地名と合成地名を交互に試行して混ざる候補を作る
  const regResult = getRegisteredPoolWithTagFallback(dataset.places, filter);
  const hasRegistered = regResult.pool.length > 0;
  const hasComposed = Boolean(
    dataset.placeParts &&
      (collectCompatiblePlacePairs(dataset.placeParts, { filter, ignoreTags: false }).length > 0 ||
        (filter.tags &&
          filter.tags.length > 0 &&
          collectCompatiblePlacePairs(dataset.placeParts, { filter, ignoreTags: true }).length > 0)),
  );

  if (!hasRegistered && !hasComposed) return [];

  const startWithRegistered = rng() < 0.5;
  const maxAttempts = count * 14;
  for (let i = 0; i < maxAttempts && results.length < count; i++) {
    const preferRegistered = i % 2 === 0 ? startWithRegistered : !startWithRegistered;
    let added = false;

    if (preferRegistered && hasRegistered) {
      const picked = pickRandom(regResult.pool, rng);
      added = tryPush(picked ? toRegisteredGeneratedPlace(picked, regResult.relaxedTags) : null);
    } else if (!preferRegistered && hasComposed && dataset.placeParts) {
      const composed = generateComposedPlace(dataset.placeParts, { filter, rng });
      added = tryPush(composed ? toComposedGeneratedPlace(composed, registeredByText) : null);
    }

    // 優先側が重複などで追加できなかった場合はもう一方を試行
    if (!added) {
      if (preferRegistered && hasComposed && dataset.placeParts) {
        const composed = generateComposedPlace(dataset.placeParts, { filter, rng });
        tryPush(composed ? toComposedGeneratedPlace(composed, registeredByText) : null);
      } else if (!preferRegistered && hasRegistered) {
        const picked = pickRandom(regResult.pool, rng);
        tryPush(picked ? toRegisteredGeneratedPlace(picked, regResult.relaxedTags) : null);
      }
    }
  }

  return results;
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
