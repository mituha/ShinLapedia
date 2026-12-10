import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  NAME_GENDER_LABELS,
  NAME_GENDERS,
  PLACE_TYPE_LABELS,
  PLACE_TYPES,
  type NameGender,
  type NameRecord,
  type PlaceRecord,
  type PlaceType,
} from '../../../schema/name.js';
import type { NameDataset } from '../lib/name-data.js';
import { entryUrl } from '../lib/paths.js';
import {
  filterPlaces,
  findMatchingWikiId,
  findMatchingWikiIdsForPerson,
  formatPersonCopyText,
  formatSingleCopyText,
  generatePerson,
  pickRandom,
  searchNameRecords,
  type CopyFormat,
  type PersonCandidate,
} from '../lib/name-generator.js';

interface NameGeneratorProps {
  dataUrl: string;
  basePath: string;
  wikiEntryIds: string[];
}

type ActiveTab = 'person' | 'place' | 'search';

const COPY_FORMAT_LABELS: Record<CopyFormat, string> = {
  kakuyomu: 'カクヨム記法ルビ（|漢字《よみ》）',
  plain: '通常表記のみ',
  reading: '括弧読み付き（漢字（よみ））',
};

export default function NameGenerator({ dataUrl, basePath, wikiEntryIds }: NameGeneratorProps) {
  const wikiEntrySet = useMemo(() => new Set(wikiEntryIds), [wikiEntryIds]);
  const [dataset, setDataset] = useState<NameDataset | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>('person');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copyFormat, setCopyFormat] = useState<CopyFormat>('kakuyomu');

  // 人名タブ状態
  const [gender, setGender] = useState<NameGender | 'all'>('all');
  const [personTags, setPersonTags] = useState<string[]>([]);
  const [lockSurname, setLockSurname] = useState(false);
  const [lockGivenName, setLockGivenName] = useState(false);
  const [currentPerson, setCurrentPerson] = useState<PersonCandidate | null>(null);
  const [batchPersons, setBatchPersons] = useState<PersonCandidate[]>([]);

  // 地名タブ状態
  const [placeType, setPlaceType] = useState<PlaceType | 'all'>('all');
  const [placeTags, setPlaceTags] = useState<string[]>([]);
  const [pickedPlace, setPickedPlace] = useState<PlaceRecord | null>(null);

  // 横断検索タブ状態
  const [searchQuery, setSearchQuery] = useState('');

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
      // クリップボード API 非対応時はフォールバック不要で静かに無視
    }
  }, []);

  const toggleTag = (tag: string, list: string[], setter: (next: string[]) => void) => {
    setter(list.includes(tag) ? list.filter((t) => t !== tag) : [...list, tag]);
  };

  const handleGeneratePerson = (overrideLock?: { surname?: boolean; given?: boolean }) => {
    if (!dataset) return;
    const next = generatePerson(dataset, {
      filter: { gender, tags: personTags },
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
        filter: { gender, tags: personTags },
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
    return filterPlaces(dataset.places, { placeType, tags: placeTags });
  }, [dataset, placeType, placeTags]);

  const handlePickPlace = () => {
    setPickedPlace(pickRandom(filteredPlaces));
  };

  const searchHits: NameRecord[] = useMemo(() => {
    if (!dataset) return [];
    return searchNameRecords(dataset, searchQuery, 60);
  }, [dataset, searchQuery]);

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
          地名（{dataset.places.length} 件）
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
                <div className="gen-person-display">
                  <div className="gen-name-part">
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
                  <div className="gen-name-part">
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
                  </div>
                </div>

                <div className="gen-meta-notes">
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
                  const matchedWiki = findMatchingWikiIdsForPerson(currentPerson, wikiEntrySet);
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
              <p className="gen-status">選択した条件に一致する候補が見つかりませんでした。タグや性別を緩めてお試しください。</p>
            )}
          </div>

          {batchPersons.length > 0 && (
            <div className="gen-batch-box">
              <h3 className="gen-sub-title">生成候補（5 件）</h3>
              <ul className="gen-candidate-list">
                {batchPersons.map((cand, idx) => {
                  const key = `batch-${idx}-${cand.surname.id}-${cand.givenName.id}`;
                  const matchedWiki = findMatchingWikiIdsForPerson(cand, wikiEntrySet);
                  return (
                    <li key={key} className="gen-candidate-item">
                      <div>
                        <span className="gen-cand-name">
                          {cand.surname.text} {cand.givenName.text}
                        </span>
                        <span className="gen-cand-reading">
                          （{cand.surname.reading} {cand.givenName.reading}）
                        </span>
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
        <section className="gen-panel" aria-label="地名絞り込み・抽選">
          <div className="gen-filter-box">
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
                    void copyText(formatSingleCopyText(pickedPlace, copyFormat), 'picked-place')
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
                  {PLACE_TYPE_LABELS[pickedPlace.place_type]} /{' '}
                  {pickedPlace.tags.map((t) => `#${t}`).join(' ')}
                  {pickedPlace.note && ` — ${pickedPlace.note}`}
                </p>
                {(() => {
                  const wikiId = findMatchingWikiId(pickedPlace.text, wikiEntrySet);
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
              const wikiId = findMatchingWikiId(p.text, wikiEntrySet);
              return (
                <li key={p.id} className="gen-candidate-item">
                  <div>
                    <span className="gen-cand-name">{p.text}</span>
                    <span className="gen-cand-reading">（{p.reading}）</span>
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
        </section>
      )}

      {activeTab === 'search' && (
        <section className="gen-panel" aria-label="人名・地名 横断検索">
          <div className="search-input-wrap">
            <input
              type="search"
              className="search-input"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="姓・名・地名を表記・読み・タグ・メモから検索（例: かづの、海辺、古風）"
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
                  const wikiId = findMatchingWikiId(rec.text, wikiEntrySet);
                  return (
                    <li key={rec.id} className="gen-candidate-item">
                      <div>
                        <span className="gen-cand-name">{rec.text}</span>
                        <span className="gen-cand-reading">（{rec.reading}）</span>
                        <span className="gen-cand-badge">{kindLabel}</span>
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
