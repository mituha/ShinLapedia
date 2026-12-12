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
  type PlaceRecord,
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
  generateComposedPlace,
  generatePerson,
  isWesternFullName,
  pickRandom,
  searchNameRecords,
  type ComposedPlaceCandidate,
  type CopyFormat,
  type KanjiUsabilityFilter,
  type PersonCandidate,
  type PersonCultureFilter,
  type PlaceCultureFilter,
} from '../lib/name-generator.js';

interface NameGeneratorProps {
  dataUrl: string;
  basePath: string;
  wikiEntryIds: string[];
  wikiAliasEntries?: Array<[string, string]>;
}

type ActiveTab = 'person' | 'place' | 'search';
type PlaceMode = 'registered' | 'compose';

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
  { value: 'usable', label: '戸籍使用可のみ' },
  { value: 'unusable', label: '不可の字を含む（創作向け）' },
];

function renderKanjiBadge(ku: KanjiUsability | undefined, isSurname = false) {
  if (!ku) return null;
  const tooltip = isSurname
    ? '戸籍の「名」に使える漢字かどうかの判定です（姓の戸籍上の制限とは異なります）'
    : '戸籍の「名」に使える漢字かどうかの判定です（常用漢字2,136字＋人名用漢字864字＋かな・々）';
  if (ku.usable) {
    return (
      <span className="gen-kanji-badge is-usable" title={tooltip}>
        戸籍使用可
      </span>
    );
  }
  return (
    <span className="gen-kanji-badge is-unusable" title={tooltip}>
      戸籍使用不可（創作向け） 不可: {ku.unusableChars.join('・')}
    </span>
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

  // 地名タブ状態
  const [placeMode, setPlaceMode] = useState<PlaceMode>('registered');
  const [placeCulture, setPlaceCulture] = useState<PlaceCultureFilter>('all');
  const [placeType, setPlaceType] = useState<PlaceType | 'all'>('all');
  const [placeTags, setPlaceTags] = useState<string[]>([]);
  const [pickedPlace, setPickedPlace] = useState<PlaceRecord | null>(null);

  // 地名合成モード状態
  const [lockStem, setLockStem] = useState(false);
  const [lockAffix, setLockAffix] = useState(false);
  const [composedPlace, setComposedPlace] = useState<ComposedPlaceCandidate | null>(null);
  const [batchComposedPlaces, setBatchComposedPlaces] = useState<ComposedPlaceCandidate[]>([]);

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
        setPickedPlace(pickRandom(data.places));
        if (data.placeParts) {
          setComposedPlace(generateComposedPlace(data.placeParts));
        }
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

  const toggleTag = (tag: string, list: string[], setter: (next: string[]) => void) => {
    setter(list.includes(tag) ? list.filter((t) => t !== tag) : [...list, tag]);
  };

  const handleSelectPersonCulture = (nextCulture: PersonCultureFilter) => {
    setPersonCulture(nextCulture);
    setLockSurname(false);
    setLockGivenName(false);
    if (dataset) {
      setCurrentPerson(
        generatePerson(dataset, {
          filter: { culture: nextCulture, gender, tags: personTags, kanjiUsability: kanjiFilter },
        }),
      );
    }
  };

  const handleSelectKanjiFilter = (nextKanji: KanjiUsabilityFilter) => {
    setKanjiFilter(nextKanji);
    setLockSurname(false);
    setLockGivenName(false);
    if (dataset) {
      setCurrentPerson(
        generatePerson(dataset, {
          filter: { culture: personCulture, gender, tags: personTags, kanjiUsability: nextKanji },
        }),
      );
    }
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

  const filteredPlaces = useMemo(() => {
    if (!dataset) return [];
    return filterPlaces(dataset.places, { culture: placeCulture, placeType, tags: placeTags });
  }, [dataset, placeCulture, placeType, placeTags]);

  const handlePickPlace = () => {
    setPickedPlace(pickRandom(filteredPlaces));
  };

  const handleSelectPlaceCulture = (nextCulture: PlaceCultureFilter) => {
    setPlaceCulture(nextCulture);
    setLockStem(false);
    setLockAffix(false);
    if (dataset?.placeParts) {
      setComposedPlace(
        generateComposedPlace(dataset.placeParts, {
          filter: { culture: nextCulture, placeType, tags: placeTags },
        }),
      );
    }
  };

  const handleGenerateComposedPlace = (overrideLock?: { stem?: boolean; affix?: boolean }) => {
    if (!dataset?.placeParts) return;
    const next = generateComposedPlace(dataset.placeParts, {
      filter: { culture: placeCulture, placeType, tags: placeTags },
      current: composedPlace,
      lockStem: overrideLock?.stem ?? lockStem,
      lockAffix: overrideLock?.affix ?? lockAffix,
    });
    setComposedPlace(next);
  };

  const handleGenerateComposedBatch = () => {
    if (!dataset?.placeParts) return;
    const list: ComposedPlaceCandidate[] = [];
    for (let i = 0; i < 5; i++) {
      const candidate = generateComposedPlace(dataset.placeParts, {
        filter: { culture: placeCulture, placeType, tags: placeTags },
        current: composedPlace,
        lockStem,
        lockAffix,
      });
      if (candidate) list.push(candidate);
    }
    setBatchComposedPlaces(list);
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
          地名（登録 {dataset.places.length} 件＋合成）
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
                  onClick={() => setGender('all')}
                >
                  すべて
                </button>
                {NAME_GENDERS.map((g) => (
                  <button
                    key={g}
                    type="button"
                    className={`gen-chip ${gender === g ? 'is-selected' : ''}`}
                    onClick={() => setGender(g)}
                  >
                    {NAME_GENDER_LABELS[g]}
                  </button>
                ))}
              </div>
            </div>

            <div className="gen-filter-row">
              <span className="gen-filter-label">戸籍漢字</span>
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
                    onClick={() => setPersonTags([])}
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
                    onClick={() => toggleTag(t.name, personTags, setPersonTags)}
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
                      {renderKanjiBadge(currentPerson.surname.kanjiUsability, true)}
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
                      {renderKanjiBadge(currentPerson.givenName.kanjiUsability, false)}
                      <button
                        type="button"
                        className={`gen-lock-btn ${lockGivenName ? 'is-locked' : ''}`}
                        onClick={() => setLockGivenName((v) => !v)}
                        aria-pressed={lockGivenName}
                      >
                        {lockGivenName ? '🔒 名を固定中' : '🔓 名を固定'}
                      </button>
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
                選択した条件に一致する候補が見つかりませんでした。タグや性別・文化圏を緩めてお試しください。
              </p>
            )}
          </div>

          {batchPersons.length > 0 && (
            <div className="gen-batch-box">
              <h3 className="gen-sub-title">生成候補（5 件）</h3>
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
                        {(() => {
                          const sKu = cand.surname.kanjiUsability;
                          const gKu = cand.givenName.kanjiUsability;
                          const unusable = Array.from(
                            new Set([...(sKu?.unusableChars ?? []), ...(gKu?.unusableChars ?? [])]),
                          );
                          return renderKanjiBadge(
                            { usable: unusable.length === 0, unusableChars: unusable },
                            false,
                          );
                        })()}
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
        <section className="gen-panel" aria-label="地名絞り込み・抽選・合成">
          <div className="gen-filter-box">
            <div className="gen-filter-row">
              <span className="gen-filter-label">モード</span>
              <div className="gen-chip-group">
                <button
                  type="button"
                  className={`gen-chip ${placeMode === 'registered' ? 'is-selected' : ''}`}
                  onClick={() => setPlaceMode('registered')}
                >
                  登録地名から引く（{dataset.places.length} 件）
                </button>
                <button
                  type="button"
                  className={`gen-chip ${placeMode === 'compose' ? 'is-selected' : ''}`}
                  onClick={() => setPlaceMode('compose')}
                >
                  語幹×接辞で合成生成（語幹 {dataset.placeParts?.stems.length ?? 0} × 接辞{' '}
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
                  onClick={() => setPlaceType('all')}
                >
                  すべて
                </button>
                {PLACE_TYPES.map((pt) => (
                  <button
                    key={pt}
                    type="button"
                    className={`gen-chip ${placeType === pt ? 'is-selected' : ''}`}
                    onClick={() => setPlaceType(pt)}
                  >
                    {PLACE_TYPE_LABELS[pt]}
                  </button>
                ))}
              </div>
            </div>

            <div className="gen-filter-row">
              <span className="gen-filter-label">戸籍漢字</span>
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
                {placeTags.length > 0 && (
                  <button
                    type="button"
                    className="gen-reset-link"
                    onClick={() => setPlaceTags([])}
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
                    onClick={() => toggleTag(t.name, placeTags, setPlaceTags)}
                  >
                    #{t.name}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {placeMode === 'registered' ? (
            <>
              <div className="gen-result-card">
                <div className="gen-actions">
                  <button
                    type="button"
                    className="gen-btn-primary"
                    onClick={handlePickPlace}
                    disabled={filteredPlaces.length === 0}
                  >
                    条件内からランダム抽出（対象 {filteredPlaces.length} 件）
                  </button>
                  {pickedPlace && (
                    <button
                      type="button"
                      className="gen-btn"
                      onClick={() =>
                        void copyText(
                          formatSingleCopyText(pickedPlace, copyFormat),
                          'picked-place',
                        )
                      }
                    >
                      {copiedId === 'picked-place' ? 'コピーしました' : '抽出結果をコピー'}
                    </button>
                  )}
                </div>

                {pickedPlace && (
                  <div className="gen-picked-place">
                    <span className="gen-reading">{pickedPlace.reading}</span>
                    <p className="gen-text">{pickedPlace.text}</p>
                    <p className="gen-place-meta">
                      {NAME_CULTURE_LABELS[pickedPlace.culture]} /{' '}
                      {PLACE_TYPE_LABELS[pickedPlace.place_type]} /{' '}
                      {pickedPlace.tags.map((t) => `#${t}`).join(' ')}
                      {pickedPlace.note && ` — ${pickedPlace.note}`}
                    </p>
                    {(() => {
                      const wikiId = findMatchingWikiId(
                        pickedPlace.text,
                        wikiEntrySet,
                        wikiAliasMap,
                      );
                      if (!wikiId) return null;
                      return (
                        <div className="gen-wiki-links">
                          <a href={entryUrl(wikiId, basePath)} className="gen-wiki-link">
                            Wiki で見る: {wikiId}
                          </a>
                        </div>
                      );
                    })()}
                  </div>
                )}
              </div>

              <h3 className="gen-sub-title">該当する地名一覧（{filteredPlaces.length} 件）</h3>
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
            </>
          ) : (
            <>
              <div className="gen-result-card">
                {composedPlace ? (
                  <>
                    <div className="gen-picked-place">
                      <span className="gen-reading">{composedPlace.reading}</span>
                      <p className="gen-text">{composedPlace.text}</p>
                      <p className="gen-place-meta">
                        {NAME_CULTURE_LABELS[composedPlace.culture]} /{' '}
                        {PLACE_TYPE_LABELS[composedPlace.placeType]} /{' '}
                        {composedPlace.tags.map((t) => `#${t}`).join(' ')}
                        {composedPlace.stem.note && ` — ${composedPlace.stem.note}`}
                      </p>
                    </div>

                    <div className="gen-person-display">
                      <div className="gen-name-part">
                        <span className="gen-reading">語幹（{composedPlace.stem.reading}）</span>
                        <span className="gen-text">{composedPlace.stem.text}</span>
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
                          {composedPlace.affix.position === 'prefix' ? '接頭辞' : '接尾辞'}（
                          {composedPlace.affix.reading}）
                        </span>
                        <span className="gen-text">{composedPlace.affix.text}</span>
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

                    <div className="gen-actions">
                      <button
                        type="button"
                        className="gen-btn-primary"
                        onClick={() => handleGenerateComposedPlace()}
                      >
                        ランダム合成
                      </button>
                      <button
                        type="button"
                        className="gen-btn"
                        onClick={() => handleGenerateComposedPlace({ stem: false, affix: true })}
                      >
                        語幹だけ振り直す
                      </button>
                      <button
                        type="button"
                        className="gen-btn"
                        onClick={() => handleGenerateComposedPlace({ stem: true, affix: false })}
                      >
                        接辞だけ振り直す
                      </button>
                      <button
                        type="button"
                        className="gen-btn"
                        onClick={handleGenerateComposedBatch}
                      >
                        5 件まとめて合成
                      </button>
                      <button
                        type="button"
                        className="gen-btn"
                        onClick={() =>
                          void copyText(
                            formatSingleCopyText(composedPlace, copyFormat),
                            'composed-main',
                          )
                        }
                      >
                        {copiedId === 'composed-main' ? 'コピーしました' : 'コピー'}
                      </button>
                    </div>

                    {(() => {
                      const wikiId = findMatchingWikiId(
                        composedPlace.text,
                        wikiEntrySet,
                        wikiAliasMap,
                      );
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
                    選択した条件に一致する合成パーツが見つかりませんでした。条件を緩めてお試しください。
                  </p>
                )}
              </div>

              {batchComposedPlaces.length > 0 && (
                <div className="gen-batch-box">
                  <h3 className="gen-sub-title">合成地名候補（5 件）</h3>
                  <ul className="gen-candidate-list">
                    {batchComposedPlaces.map((cand, idx) => {
                      const key = `cbatch-${idx}-${cand.stem.id}-${cand.affix.id}`;
                      const wikiId = findMatchingWikiId(cand.text, wikiEntrySet, wikiAliasMap);
                      return (
                        <li key={key} className="gen-candidate-item">
                          <div>
                            <span className="gen-cand-name">{cand.text}</span>
                            <span className="gen-cand-reading">（{cand.reading}）</span>
                            <span className="gen-cand-badge">
                              {NAME_CULTURE_LABELS[cand.culture]}
                            </span>
                            <span className="gen-cand-badge">
                              {PLACE_TYPE_LABELS[cand.placeType]}
                            </span>
                            {wikiId && (
                              <a href={entryUrl(wikiId, basePath)} className="gen-wiki-link">
                                Wiki
                              </a>
                            )}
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
                </div>
              )}
            </>
          )}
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
                        {renderKanjiBadge(rec.kanjiUsability, rec.kind === 'surname')}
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
