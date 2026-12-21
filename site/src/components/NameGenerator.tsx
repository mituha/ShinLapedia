import { useCallback, useEffect, useMemo, useState } from 'react';
import type { KanjiUsability } from '../../../schema/kanji-usability.js';
import {
  NAME_CULTURE_LABELS,
  NAME_CULTURES,
  NAME_GENDER_LABELS,
  NAME_GENDERS,
  PLACE_TYPE_LABELS,
  PLACE_TYPES,
  type NameGender,
  type PlaceType,
} from '../../../schema/name.js';
import type { EnrichedNameRecord, NameDataset } from '../lib/name-data.js';
import { entryUrl } from '../lib/paths.js';
import {
  filterPlaces,
  findMatchingWikiId,
  findMatchingWikiIdsForPerson,
  formatPersonCopyText,
  formatSingleCopyText,
  generatePerson,
  generatePlace,
  generatePlaceBatch,
  getAvailableAffixOptions,
  isWesternFullName,
  searchNameRecords,
  type CopyFormat,
  type GeneratedPlaceCandidate,
  type KanjiUsabilityFilter,
  type PersonCandidate,
  type PersonCultureFilter,
  type PlaceCultureFilter,
  type PlaceFilter,
  type PlaceMode,
} from '../lib/name-generator.js';

interface NameGeneratorProps {
  dataUrl: string;
  basePath: string;
  wikiEntryIds: string[];
  wikiAliasEntries?: Array<[string, string]>;
}

type ActiveTab = 'person' | 'place' | 'search';

const COPY_FORMAT_LABELS: Record<CopyFormat, string> = {
  kakuyomu: 'カクヨム記法ルビ（|漢字《よみ》）',
  plain: '通常表記のみ',
  reading: '括弧読み付き（漢字（よみ））',
};

const PERSON_CULTURE_OPTIONS: { value: PersonCultureFilter; label: string }[] = [
  { value: 'all', label: 'すべて' },
  ...NAME_CULTURES.map((c) => ({ value: c as PersonCultureFilter, label: NAME_CULTURE_LABELS[c] })),
  { value: 'ja-western-mix', label: '和風姓×西洋名' },
];

const PLACE_CULTURE_OPTIONS: { value: PlaceCultureFilter; label: string }[] = [
  { value: 'all', label: 'すべて' },
  ...NAME_CULTURES.map((c) => ({ value: c as PlaceCultureFilter, label: NAME_CULTURE_LABELS[c] })),
];

const KANJI_USABILITY_OPTIONS: { value: KanjiUsabilityFilter; label: string }[] = [
  { value: 'all', label: '指定なし' },
  { value: 'usable', label: '使用可のみ' },
  { value: 'unusable', label: '不可の字を含む（創作向け）' },
];

const GIVEN_KANJI_TOOLTIP =
  '常用漢字・人名用漢字・かな等による、戸籍の「名」に使える文字かどうかの判定です（姓や地名の制限とは異なります）';

function renderGivenKanjiBadge(ku: KanjiUsability | undefined) {
  if (!ku) return null;
  if (ku.usable) {
    return (
      <span className="gen-kanji-badge is-usable" title={GIVEN_KANJI_TOOLTIP}>
        戸籍の名に使用可
      </span>
    );
  }
  return (
    <span className="gen-kanji-badge is-unusable" title={GIVEN_KANJI_TOOLTIP}>
      戸籍の名に使用不可（創作向け） 不可: {ku.unusableChars.join('・')}
    </span>
  );
}

function renderPlaceSourceBadge(cand: GeneratedPlaceCandidate) {
  return (
    <>
      <span
        className={`gen-source-badge ${cand.source === 'registered' ? 'is-registered' : 'is-composed'}`}
      >
        {cand.source === 'registered' ? '登録地名' : '合成地名'}
      </span>
      {cand.source === 'composed' && cand.isRegisteredMatch && (
        <span className="gen-source-badge is-registered-match">登録済み</span>
      )}
    </>
  );
}

export default function NameGenerator({
  dataUrl,
  basePath,
  wikiEntryIds,
  wikiAliasEntries = [],
}: NameGeneratorProps) {
  const wikiEntrySet = useMemo(() => new Set(wikiEntryIds), [wikiEntryIds]);
  const wikiAliasMap = useMemo(() => new Map(wikiAliasEntries), [wikiAliasEntries]);
  const [dataset, setDataset] = useState<NameDataset | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>('person');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copyFormat, setCopyFormat] = useState<CopyFormat>('kakuyomu');

  // 人名タブ状態
  const [personCulture, setPersonCulture] = useState<PersonCultureFilter>('all');
  const [gender, setGender] = useState<NameGender | 'all'>('all');
  const [kanjiFilter, setKanjiFilter] = useState<KanjiUsabilityFilter>('all');
  const [personTags, setPersonTags] = useState<string[]>([]);
  const [lockSurname, setLockSurname] = useState(false);
  const [lockGivenName, setLockGivenName] = useState(false);
  const [currentPerson, setCurrentPerson] = useState<PersonCandidate | null>(null);
  const [batchPersons, setBatchPersons] = useState<PersonCandidate[]>([]);

  // 地名タブ状態（初期表示: 両方からランダム、1件＋候補5件を即生成）
  const [placeMode, setPlaceMode] = useState<PlaceMode>('both');
  const [placeCulture, setPlaceCulture] = useState<PlaceCultureFilter>('all');
  const [placeType, setPlaceType] = useState<PlaceType | 'all'>('all');
  const [placeAffixKey, setPlaceAffixKey] = useState<string>('all');
  const [placeTags, setPlaceTags] = useState<string[]>([]);
  const [lockStem, setLockStem] = useState(false);
  const [lockAffix, setLockAffix] = useState(false);
  const [currentPlace, setCurrentPlace] = useState<GeneratedPlaceCandidate | null>(null);
  const [batchPlaces, setBatchPlaces] = useState<GeneratedPlaceCandidate[]>([]);

  // 横断検索タブ状態
  const [searchQuery, setSearchQuery] = useState('');
  const [searchCulture, setSearchCulture] = useState<PlaceCultureFilter>('all');

  useEffect(() => {
    let mounted = true;
    fetch(dataUrl)
      .then((res) => {
        if (!res.ok) throw new Error(`名前データの読み込みに失敗しました (${res.status})`);
        return res.json() as Promise<NameDataset>;
      })
      .then((data) => {
        if (!mounted) return;
        setDataset(data);
        setCurrentPerson(generatePerson(data));
        const initialPlace = generatePlace(data, { mode: 'both' });
        setCurrentPlace(initialPlace);
        setBatchPlaces(generatePlaceBatch(data, { mode: 'both', count: 5 }));
        setLoading(false);
      })
      .catch((err) => {
        if (!mounted) return;
        setError(err instanceof Error ? err.message : 'データの読み込み中にエラーが発生しました');
        setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [dataUrl]);

  const copyText = useCallback(async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(key);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === key ? null : prev));
      }, 1600);
    } catch {
      // クリップボード API 非対応時は静かに無視
    }
  }, []);

  // --- 人名タブハンドラ ---
  const regeneratePersonWith = (next: {
    culture?: PersonCultureFilter;
    gender?: NameGender | 'all';
    kanji?: KanjiUsabilityFilter;
    tags?: string[];
  }) => {
    if (!dataset) return;
    setCurrentPerson(
      generatePerson(dataset, {
        filter: {
          culture: next.culture ?? personCulture,
          gender: next.gender ?? gender,
          tags: next.tags ?? personTags,
          kanjiUsability: next.kanji ?? kanjiFilter,
        },
      }),
    );
  };

  const handleSelectPersonCulture = (nextCulture: PersonCultureFilter) => {
    setPersonCulture(nextCulture);
    setLockSurname(false);
    setLockGivenName(false);
    regeneratePersonWith({ culture: nextCulture });
  };

  const handleSelectGender = (nextGender: NameGender | 'all') => {
    setGender(nextGender);
    setLockGivenName(false);
    regeneratePersonWith({ gender: nextGender });
  };

  const handleSelectKanjiFilter = (nextKanji: KanjiUsabilityFilter) => {
    setKanjiFilter(nextKanji);
    setLockGivenName(false);
    regeneratePersonWith({ kanji: nextKanji });
  };

  const handleTogglePersonTag = (tag: string) => {
    const nextTags = personTags.includes(tag)
      ? personTags.filter((t) => t !== tag)
      : [...personTags, tag];
    setPersonTags(nextTags);
    regeneratePersonWith({ tags: nextTags });
  };

  const handleResetPersonTags = () => {
    setPersonTags([]);
    regeneratePersonWith({ tags: [] });
  };

  const handleGeneratePerson = (overrideLock?: { surname?: boolean; given?: boolean }) => {
    if (!dataset) return;
    const next = generatePerson(dataset, {
      filter: { culture: personCulture, gender, tags: personTags, kanjiUsability: kanjiFilter },
      current: currentPerson,
      lockSurname: overrideLock?.surname ?? lockSurname,
      lockGivenName: overrideLock?.given ?? lockGivenName,
    });
    setCurrentPerson(next);
  };

  const handleGenerateBatch = () => {
    if (!dataset) return;
    const list: PersonCandidate[] = [];
    for (let i = 0; i < 5; i++) {
      const candidate = generatePerson(dataset, {
        filter: { culture: personCulture, gender, tags: personTags, kanjiUsability: kanjiFilter },
        current: currentPerson,
        lockSurname,
        lockGivenName,
      });
      if (candidate) list.push(candidate);
    }
    setBatchPersons(list);
  };

  // --- 地名タブ派生データ＆ハンドラ ---
  const availableAffixOptions = useMemo(() => {
    if (!dataset?.placeParts) return [];
    return getAvailableAffixOptions(dataset.placeParts, {
      culture: placeCulture,
      placeType,
    });
  }, [dataset, placeCulture, placeType]);

  const currentPlaceFilter: PlaceFilter = useMemo(
    () => ({
      culture: placeCulture,
      placeType,
      affixKey: placeAffixKey,
      tags: placeTags,
    }),
    [placeCulture, placeType, placeAffixKey, placeTags],
  );

  const filteredPlaces = useMemo(() => {
    if (!dataset) return [];
    return filterPlaces(dataset.places, currentPlaceFilter);
  }, [dataset, currentPlaceFilter]);

  const regeneratePlaceState = (
    nextMode: PlaceMode,
    nextFilter: PlaceFilter,
  ) => {
    setLockStem(false);
    setLockAffix(false);
    if (!dataset) return;
    setCurrentPlace(generatePlace(dataset, { mode: nextMode, filter: nextFilter }));
    setBatchPlaces(generatePlaceBatch(dataset, { mode: nextMode, filter: nextFilter, count: 5 }));
  };

  const handleSelectPlaceMode = (nextMode: PlaceMode) => {
    setPlaceMode(nextMode);
    regeneratePlaceState(nextMode, currentPlaceFilter);
  };

  const handleSelectPlaceCulture = (nextCulture: PlaceCultureFilter) => {
    setPlaceCulture(nextCulture);
    const nextOptions = dataset?.placeParts
      ? getAvailableAffixOptions(dataset.placeParts, { culture: nextCulture, placeType })
      : [];
    const nextAffix = nextOptions.some((o) => o.key === placeAffixKey) ? placeAffixKey : 'all';
    setPlaceAffixKey(nextAffix);
    regeneratePlaceState(placeMode, {
      culture: nextCulture,
      placeType,
      affixKey: nextAffix,
      tags: placeTags,
    });
  };

  const handleSelectPlaceType = (nextType: PlaceType | 'all') => {
    setPlaceType(nextType);
    const nextOptions = dataset?.placeParts
      ? getAvailableAffixOptions(dataset.placeParts, { culture: placeCulture, placeType: nextType })
      : [];
    const nextAffix = nextOptions.some((o) => o.key === placeAffixKey) ? placeAffixKey : 'all';
    setPlaceAffixKey(nextAffix);
    regeneratePlaceState(placeMode, {
      culture: placeCulture,
      placeType: nextType,
      affixKey: nextAffix,
      tags: placeTags,
    });
  };

  const handleSelectPlaceAffix = (nextAffix: string) => {
    setPlaceAffixKey(nextAffix);
    regeneratePlaceState(placeMode, {
      culture: placeCulture,
      placeType,
      affixKey: nextAffix,
      tags: placeTags,
    });
  };

  const handleTogglePlaceTag = (tag: string) => {
    const nextTags = placeTags.includes(tag)
      ? placeTags.filter((t) => t !== tag)
      : [...placeTags, tag];
    setPlaceTags(nextTags);
    regeneratePlaceState(placeMode, {
      culture: placeCulture,
      placeType,
      affixKey: placeAffixKey,
      tags: nextTags,
    });
  };

  const handleResetPlaceTags = () => {
    setPlaceTags([]);
    regeneratePlaceState(placeMode, {
      culture: placeCulture,
      placeType,
      affixKey: placeAffixKey,
      tags: [],
    });
  };

  const handleGeneratePlace = (overrideLock?: { stem?: boolean; affix?: boolean }) => {
    if (!dataset) return;
    const currentComposed = currentPlace?.source === 'composed' ? currentPlace.composed : null;
    const effectiveLockStem = overrideLock?.stem ?? (currentComposed ? lockStem : false);
    const effectiveLockAffix = overrideLock?.affix ?? (currentComposed ? lockAffix : false);
    const next = generatePlace(dataset, {
      mode: placeMode,
      filter: currentPlaceFilter,
      currentComposed,
      lockStem: effectiveLockStem,
      lockAffix: effectiveLockAffix,
    });
    setCurrentPlace(next);
  };

  const handleGeneratePlaceBatch = () => {
    if (!dataset) return;
    const currentComposed = currentPlace?.source === 'composed' ? currentPlace.composed : null;
    setBatchPlaces(
      generatePlaceBatch(dataset, {
        mode: placeMode,
        filter: currentPlaceFilter,
        currentComposed,
        lockStem: currentComposed ? lockStem : false,
        lockAffix: currentComposed ? lockAffix : false,
        count: 5,
      }),
    );
  };

  const searchHits: EnrichedNameRecord[] = useMemo(() => {
    if (!dataset) return [];
    return searchNameRecords(dataset, searchQuery, 60, searchCulture);
  }, [dataset, searchQuery, searchCulture]);

  if (loading) {
    return <p className="gen-status">名前データを読み込み中…</p>;
  }
  if (error || !dataset) {
    return <p className="gen-status gen-error">{error ?? '名前データを取得できませんでした。'}</p>;
  }

  return (
    <div className="name-gen">
      <div className="gen-format-bar" aria-label="コピー形式設定">
        <span className="gen-filter-label">コピー形式:</span>
        <div className="gen-chip-group">
          {(['kakuyomu', 'plain', 'reading'] as CopyFormat[]).map((fmt) => (
            <button
              key={fmt}
              type="button"
              className={`gen-chip ${copyFormat === fmt ? 'is-selected' : ''}`}
              onClick={() => setCopyFormat(fmt)}
            >
              {COPY_FORMAT_LABELS[fmt]}
            </button>
          ))}
        </div>
      </div>

      <div className="gen-tabs" role="tablist" aria-label="ジェネレーター機能切替">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'person'}
          className={`gen-tab ${activeTab === 'person' ? 'is-active' : ''}`}
          onClick={() => setActiveTab('person')}
        >
          人名生成（姓 {dataset.surnames.length} × 名 {dataset.givenNames.length}）
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'place'}
          className={`gen-tab ${activeTab === 'place' ? 'is-active' : ''}`}
          onClick={() => setActiveTab('place')}
        >
          地名生成（登録 {dataset.places.length} 件＋合成）
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'search'}
          className={`gen-tab ${activeTab === 'search' ? 'is-active' : ''}`}
          onClick={() => setActiveTab('search')}
        >
          横断検索
        </button>
      </div>

      {activeTab === 'person' && (
        <section className="gen-panel" aria-label="人名ジェネレーター">
          <div className="gen-filter-box">
            <div className="gen-filter-row">
              <span className="gen-filter-label">文化圏</span>
              <div className="gen-chip-group">
                {PERSON_CULTURE_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    className={`gen-chip ${personCulture === opt.value ? 'is-selected' : ''}`}
                    onClick={() => handleSelectPersonCulture(opt.value)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="gen-filter-row">
              <span className="gen-filter-label">性別</span>
              <div className="gen-chip-group">
                <button
                  type="button"
                  className={`gen-chip ${gender === 'all' ? 'is-selected' : ''}`}
                  onClick={() => handleSelectGender('all')}
                >
                  すべて
                </button>
                {NAME_GENDERS.map((g) => (
                  <button
                    key={g}
                    type="button"
                    className={`gen-chip ${gender === g ? 'is-selected' : ''}`}
                    onClick={() => handleSelectGender(g)}
                  >
                    {NAME_GENDER_LABELS[g]}
                  </button>
                ))}
              </div>
            </div>

            <div className="gen-filter-row">
              <span className="gen-filter-label" title={GIVEN_KANJI_TOOLTIP}>
                戸籍の名に使える漢字
              </span>
              <div className="gen-chip-group">
                {KANJI_USABILITY_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    className={`gen-chip ${kanjiFilter === opt.value ? 'is-selected' : ''}`}
                    onClick={() => handleSelectKanjiFilter(opt.value)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="gen-filter-row">
              <span className="gen-filter-label">
                タグ絞り込み
                {personTags.length > 0 && (
                  <button
                    type="button"
                    className="gen-reset-link"
                    onClick={handleResetPersonTags}
                  >
                    解除
                  </button>
                )}
              </span>
              <div className="gen-chip-group">
                {dataset.tags.map((t) => (
                  <button
                    key={t.name}
                    type="button"
                    className={`gen-chip ${personTags.includes(t.name) ? 'is-selected' : ''}`}
                    onClick={() => handleTogglePersonTag(t.name)}
                    title={t.description}
                  >
                    #{t.name}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="gen-result-card">
            {currentPerson ? (
              <>
                {(() => {
                  const westernOrder = isWesternFullName(currentPerson);
                  const surnameBlock = (
                    <div className="gen-name-part" key="surname">
                      <span className="gen-reading">{currentPerson.surname.reading}</span>
                      <span className="gen-text">{currentPerson.surname.text}</span>
                      <button
                        type="button"
                        className={`gen-lock-btn ${lockSurname ? 'is-locked' : ''}`}
                        onClick={() => setLockSurname((v) => !v)}
                        aria-pressed={lockSurname}
                      >
                        {lockSurname ? '🔒 姓を固定中' : '🔓 姓を固定'}
                      </button>
                    </div>
                  );
                  const givenBlock = (
                    <div className="gen-name-part" key="given">
                      <span className="gen-reading">{currentPerson.givenName.reading}</span>
                      <span className="gen-text">{currentPerson.givenName.text}</span>
                      <button
                        type="button"
                        className={`gen-lock-btn ${lockGivenName ? 'is-locked' : ''}`}
                        onClick={() => setLockGivenName((v) => !v)}
                        aria-pressed={lockGivenName}
                      >
                        {lockGivenName ? '🔒 名を固定中' : '🔓 名を固定'}
                      </button>
                      {renderGivenKanjiBadge(currentPerson.givenName.kanjiUsability)}
                    </div>
                  );

                  return (
                    <div className="gen-person-display">
                      {westernOrder ? [givenBlock, surnameBlock] : [surnameBlock, givenBlock]}
                    </div>
                  );
                })()}

                <div className="gen-meta-notes">
                  <span className="gen-cand-badge">
                    {currentPerson.surname.culture === currentPerson.givenName.culture
                      ? NAME_CULTURE_LABELS[currentPerson.surname.culture]
                      : `${NAME_CULTURE_LABELS[currentPerson.surname.culture]} × ${NAME_CULTURE_LABELS[currentPerson.givenName.culture]}`}
                  </span>
                  <span>
                    姓タグ: {currentPerson.surname.tags.map((t) => `#${t}`).join(' ')}
                  </span>
                  <span>
                    名タグ: {currentPerson.givenName.tags.map((t) => `#${t}`).join(' ')}（
                    {NAME_GENDER_LABELS[currentPerson.givenName.gender]}）
                  </span>
                </div>

                <div className="gen-actions">
                  <button
                    type="button"
                    className="gen-btn-primary"
                    onClick={() => handleGeneratePerson()}
                  >
                    ランダム生成
                  </button>
                  <button
                    type="button"
                    className="gen-btn"
                    onClick={() => handleGeneratePerson({ surname: false, given: true })}
                  >
                    姓だけ振り直す
                  </button>
                  <button
                    type="button"
                    className="gen-btn"
                    onClick={() => handleGeneratePerson({ surname: true, given: false })}
                  >
                    名だけ振り直す
                  </button>
                  <button type="button" className="gen-btn" onClick={handleGenerateBatch}>
                    5 件まとめて生成
                  </button>
                  <button
                    type="button"
                    className="gen-btn"
                    onClick={() =>
                      void copyText(
                        formatPersonCopyText(currentPerson, copyFormat),
                        'main-person',
                      )
                    }
                  >
                    {copiedId === 'main-person' ? 'コピーしました' : 'コピー'}
                  </button>
                </div>

                {(() => {
                  const matchedWiki = findMatchingWikiIdsForPerson(
                    currentPerson,
                    wikiEntrySet,
                    wikiAliasMap,
                  );
                  if (matchedWiki.length === 0) return null;
                  return (
                    <div className="gen-wiki-links">
                      <span className="gen-filter-label">関連 Wiki 項目:</span>
                      {matchedWiki.map((id) => (
                        <a
                          key={id}
                          href={entryUrl(id, basePath)}
                          className="gen-wiki-link"
                        >
                          Wiki: {id}
                        </a>
                      ))}
                    </div>
                  );
                })()}
              </>
            ) : (
              <p className="gen-status">
                選択した条件に一致する候補が見つかりませんでした。タグや性別・文化圏・戸籍の名漢字条件を緩めてお試しください。
              </p>
            )}
          </div>

          {batchPersons.length > 0 && (
            <div className="gen-batch-box">
              <h3 className="gen-sub-title">生成候補（{batchPersons.length} 件）</h3>
              <ul className="gen-candidate-list">
                {batchPersons.map((cand, idx) => {
                  const key = `batch-${idx}-${cand.surname.id}-${cand.givenName.id}`;
                  const matchedWiki = findMatchingWikiIdsForPerson(
                    cand,
                    wikiEntrySet,
                    wikiAliasMap,
                  );
                  const western = isWesternFullName(cand);
                  const displayName = western
                    ? `${cand.givenName.text}・${cand.surname.text}`
                    : `${cand.surname.text} ${cand.givenName.text}`;
                  const displayReading = western
                    ? `${cand.givenName.reading}・${cand.surname.reading}`
                    : `${cand.surname.reading} ${cand.givenName.reading}`;

                  return (
                    <li key={key} className="gen-candidate-item">
                      <div>
                        <span className="gen-cand-name">{displayName}</span>
                        <span className="gen-cand-reading">（{displayReading}）</span>
                        <span className="gen-cand-badge">
                          {cand.surname.culture === cand.givenName.culture
                            ? NAME_CULTURE_LABELS[cand.surname.culture]
                            : 'ミックス'}
                        </span>
                        {renderGivenKanjiBadge(cand.givenName.kanjiUsability)}
                        {matchedWiki.map((id) => (
                          <a
                            key={id}
                            href={entryUrl(id, basePath)}
                            className="gen-wiki-link"
                          >
                            Wiki: {id}
                          </a>
                        ))}
                      </div>
                      <button
                        type="button"
                        className="gen-copy-mini"
                        onClick={() =>
                          void copyText(formatPersonCopyText(cand, copyFormat), key)
                        }
                      >
                        {copiedId === key ? '済' : 'コピー'}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </section>
      )}

      {activeTab === 'place' && (
        <section className="gen-panel" aria-label="地名ランダム生成・絞り込み">
          <div className="gen-filter-box">
            <div className="gen-filter-row">
              <span className="gen-filter-label">生成方式</span>
              <div className="gen-chip-group">
                <button
                  type="button"
                  className={`gen-chip ${placeMode === 'both' ? 'is-selected' : ''}`}
                  onClick={() => handleSelectPlaceMode('both')}
                >
                  両方からランダム
                </button>
                <button
                  type="button"
                  className={`gen-chip ${placeMode === 'registered' ? 'is-selected' : ''}`}
                  onClick={() => handleSelectPlaceMode('registered')}
                >
                  登録地名から引く（{dataset.places.length} 件）
                </button>
                <button
                  type="button"
                  className={`gen-chip ${placeMode === 'compose' ? 'is-selected' : ''}`}
                  onClick={() => handleSelectPlaceMode('compose')}
                >
                  語幹×接辞で合成（語幹 {dataset.placeParts?.stems.length ?? 0} × 接辞{' '}
                  {dataset.placeParts?.affixes.length ?? 0}）
                </button>
              </div>
            </div>

            <div className="gen-filter-row">
              <span className="gen-filter-label">文化圏</span>
              <div className="gen-chip-group">
                {PLACE_CULTURE_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    className={`gen-chip ${placeCulture === opt.value ? 'is-selected' : ''}`}
                    onClick={() => handleSelectPlaceCulture(opt.value)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="gen-filter-row">
              <span className="gen-filter-label">種別</span>
              <div className="gen-chip-group">
                <button
                  type="button"
                  className={`gen-chip ${placeType === 'all' ? 'is-selected' : ''}`}
                  onClick={() => handleSelectPlaceType('all')}
                >
                  すべて
                </button>
                {PLACE_TYPES.map((pt) => (
                  <button
                    key={pt}
                    type="button"
                    className={`gen-chip ${placeType === pt ? 'is-selected' : ''}`}
                    onClick={() => handleSelectPlaceType(pt)}
                  >
                    {PLACE_TYPE_LABELS[pt]}
                  </button>
                ))}
              </div>
            </div>

            {availableAffixOptions.length > 0 && (
              <div className="gen-filter-row">
                <span className="gen-filter-label">接辞</span>
                <div className="gen-chip-group gen-affix-chips">
                  <button
                    type="button"
                    className={`gen-chip ${placeAffixKey === 'all' ? 'is-selected' : ''}`}
                    onClick={() => handleSelectPlaceAffix('all')}
                  >
                    指定なし
                  </button>
                  {availableAffixOptions.map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      className={`gen-chip ${placeAffixKey === opt.key ? 'is-selected' : ''}`}
                      onClick={() => handleSelectPlaceAffix(opt.key)}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="gen-filter-row">
              <span className="gen-filter-label">
                タグ絞り込み
                {placeTags.length > 0 && (
                  <button
                    type="button"
                    className="gen-reset-link"
                    onClick={handleResetPlaceTags}
                  >
                    解除
                  </button>
                )}
              </span>
              <div className="gen-chip-group">
                {dataset.tags.map((t) => (
                  <button
                    key={t.name}
                    type="button"
                    className={`gen-chip ${placeTags.includes(t.name) ? 'is-selected' : ''}`}
                    onClick={() => handleTogglePlaceTag(t.name)}
                    title={t.description}
                  >
                    #{t.name}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="gen-result-card">
            {currentPlace ? (
              <>
                <div className="gen-picked-place gen-picked-place-top">
                  <div className="gen-place-badges">{renderPlaceSourceBadge(currentPlace)}</div>
                  <span className="gen-reading">{currentPlace.reading}</span>
                  <p className="gen-text">{currentPlace.text}</p>
                  <p className="gen-place-meta">
                    {NAME_CULTURE_LABELS[currentPlace.culture]} /{' '}
                    {PLACE_TYPE_LABELS[currentPlace.placeType]} /{' '}
                    {currentPlace.tags.map((t) => `#${t}`).join(' ')}
                    {currentPlace.note && ` — ${currentPlace.note}`}
                  </p>
                  {currentPlace.relaxedTags && (
                    <p className="gen-relaxed-note">
                      ※選択中のタグに完全一致する候補がなかったため、タグ条件を緩めて生成しました。
                    </p>
                  )}
                </div>

                {currentPlace.source === 'composed' && (
                  <div className="gen-person-display">
                    <div className="gen-name-part">
                      <span className="gen-reading">
                        語幹（{currentPlace.composed.stem.reading}）
                      </span>
                      <span className="gen-text">{currentPlace.composed.stem.text}</span>
                      <button
                        type="button"
                        className={`gen-lock-btn ${lockStem ? 'is-locked' : ''}`}
                        onClick={() => setLockStem((v) => !v)}
                        aria-pressed={lockStem}
                      >
                        {lockStem ? '🔒 語幹を固定中' : '🔓 語幹を固定'}
                      </button>
                    </div>
                    <div className="gen-name-part">
                      <span className="gen-reading">
                        {currentPlace.composed.affix.position === 'prefix' ? '接頭辞' : '接尾辞'}（
                        {currentPlace.composed.affixReading}）
                      </span>
                      <span className="gen-text">{currentPlace.composed.affix.text}</span>
                      <button
                        type="button"
                        className={`gen-lock-btn ${lockAffix ? 'is-locked' : ''}`}
                        onClick={() => setLockAffix((v) => !v)}
                        aria-pressed={lockAffix}
                      >
                        {lockAffix ? '🔒 接辞を固定中' : '🔓 接辞を固定'}
                      </button>
                    </div>
                  </div>
                )}

                <div className="gen-actions">
                  <button
                    type="button"
                    className="gen-btn-primary"
                    onClick={() => handleGeneratePlace()}
                  >
                    ランダム生成
                  </button>
                  {currentPlace.source === 'composed' && (
                    <>
                      <button
                        type="button"
                        className="gen-btn"
                        onClick={() => handleGeneratePlace({ stem: false, affix: true })}
                      >
                        語幹だけ振り直す
                      </button>
                      <button
                        type="button"
                        className="gen-btn"
                        onClick={() => handleGeneratePlace({ stem: true, affix: false })}
                      >
                        接辞だけ振り直す
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    className="gen-btn"
                    onClick={handleGeneratePlaceBatch}
                  >
                    5 件まとめて生成
                  </button>
                  <button
                    type="button"
                    className="gen-btn"
                    onClick={() =>
                      void copyText(formatSingleCopyText(currentPlace, copyFormat), 'place-main')
                    }
                  >
                    {copiedId === 'place-main' ? 'コピーしました' : 'コピー'}
                  </button>
                </div>

                {(() => {
                  const wikiId = findMatchingWikiId(currentPlace.text, wikiEntrySet, wikiAliasMap);
                  if (!wikiId) return null;
                  return (
                    <div className="gen-wiki-links">
                      <a href={entryUrl(wikiId, basePath)} className="gen-wiki-link">
                        Wiki で見る: {wikiId}
                      </a>
                    </div>
                  );
                })()}
              </>
            ) : (
              <p className="gen-status">
                選択した条件（生成方式・文化圏・種別・接辞）に一致する地名候補が見つかりませんでした。条件を緩めてお試しください。
              </p>
            )}
          </div>

          <div className="gen-batch-box">
            <h3 className="gen-sub-title">
              地名候補（{batchPlaces.length} 件）
            </h3>
            {batchPlaces.length > 0 ? (
              <ul className="gen-candidate-list">
                {batchPlaces.map((cand, idx) => {
                  const key = `pbatch-${idx}-${cand.source}-${cand.text}-${cand.reading}`;
                  const wikiId = findMatchingWikiId(cand.text, wikiEntrySet, wikiAliasMap);
                  return (
                    <li key={key} className="gen-candidate-item">
                      <div>
                        <span className="gen-cand-name">{cand.text}</span>
                        <span className="gen-cand-reading">（{cand.reading}）</span>
                        {renderPlaceSourceBadge(cand)}
                        <span className="gen-cand-badge">{NAME_CULTURE_LABELS[cand.culture]}</span>
                        <span className="gen-cand-badge">
                          {PLACE_TYPE_LABELS[cand.placeType]}
                        </span>
                        {wikiId && (
                          <a href={entryUrl(wikiId, basePath)} className="gen-wiki-link">
                            Wiki
                          </a>
                        )}
                        {cand.note && <p className="gen-cand-note">{cand.note}</p>}
                      </div>
                      <button
                        type="button"
                        className="gen-copy-mini"
                        onClick={() =>
                          void copyText(formatSingleCopyText(cand, copyFormat), key)
                        }
                      >
                        {copiedId === key ? '済' : 'コピー'}
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="gen-status">該当する地名候補はありません。</p>
            )}
          </div>

          <details className="gen-registered-details">
            <summary className="gen-registered-summary">
              該当する登録地名一覧（{filteredPlaces.length} 件）
            </summary>
            {filteredPlaces.length > 0 ? (
              <ul className="gen-candidate-list">
                {filteredPlaces.map((p) => {
                  const wikiId = findMatchingWikiId(p.text, wikiEntrySet, wikiAliasMap);
                  return (
                    <li key={p.id} className="gen-candidate-item">
                      <div>
                        <span className="gen-cand-name">{p.text}</span>
                        <span className="gen-cand-reading">（{p.reading}）</span>
                        <span className="gen-cand-badge">{NAME_CULTURE_LABELS[p.culture]}</span>
                        <span className="gen-cand-badge">{PLACE_TYPE_LABELS[p.place_type]}</span>
                        {wikiId && (
                          <a href={entryUrl(wikiId, basePath)} className="gen-wiki-link">
                            Wiki
                          </a>
                        )}
                        {p.note && <p className="gen-cand-note">{p.note}</p>}
                      </div>
                      <button
                        type="button"
                        className="gen-copy-mini"
                        onClick={() => void copyText(formatSingleCopyText(p, copyFormat), p.id)}
                      >
                        {copiedId === p.id ? '済' : 'コピー'}
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="gen-status">この条件に一致する登録地名はありません。</p>
            )}
          </details>
        </section>
      )}

      {activeTab === 'search' && (
        <section className="gen-panel" aria-label="人名・地名 横断検索">
          <div className="gen-filter-box">
            <div className="gen-filter-row">
              <span className="gen-filter-label">文化圏</span>
              <div className="gen-chip-group">
                {PLACE_CULTURE_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    className={`gen-chip ${searchCulture === opt.value ? 'is-selected' : ''}`}
                    onClick={() => setSearchCulture(opt.value)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="search-input-wrap">
            <input
              type="search"
              className="search-input"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="姓・名・地名を表記・読み・タグ・メモから検索（例: かづの、アレン、王都、古風）"
              aria-label="名前データ横断検索"
            />
            {searchQuery && (
              <button
                type="button"
                className="search-clear"
                onClick={() => setSearchQuery('')}
              >
                クリア
              </button>
            )}
          </div>

          {searchQuery.trim() && (
            <div className="gen-search-results">
              <p className="search-status">
                検索結果: <strong>{searchHits.length}</strong> 件
              </p>
              <ul className="gen-candidate-list">
                {searchHits.map((rec) => {
                  const kindLabel =
                    rec.kind === 'surname'
                      ? '姓'
                      : rec.kind === 'given_name'
                        ? `名・${NAME_GENDER_LABELS[rec.gender]}`
                        : `地名・${PLACE_TYPE_LABELS[rec.place_type]}`;
                  const wikiId = findMatchingWikiId(rec.text, wikiEntrySet, wikiAliasMap);
                  return (
                    <li key={rec.id} className="gen-candidate-item">
                      <div>
                        <span className="gen-cand-name">{rec.text}</span>
                        <span className="gen-cand-reading">（{rec.reading}）</span>
                        <span className="gen-cand-badge">{NAME_CULTURE_LABELS[rec.culture]}</span>
                        <span className="gen-cand-badge">{kindLabel}</span>
                        {rec.kind === 'given_name' && renderGivenKanjiBadge(rec.kanjiUsability)}
                        {wikiId && (
                          <a href={entryUrl(wikiId, basePath)} className="gen-wiki-link">
                            Wiki
                          </a>
                        )}
                        {rec.note && <p className="gen-cand-note">{rec.note}</p>}
                      </div>
                      <button
                        type="button"
                        className="gen-copy-mini"
                        onClick={() =>
                          void copyText(formatSingleCopyText(rec, copyFormat), `s-${rec.id}`)
                        }
                      >
                        {copiedId === `s-${rec.id}` ? '済' : 'コピー'}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
