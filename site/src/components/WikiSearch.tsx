import { useCallback, useEffect, useRef, useState } from 'react';
import type MiniSearch from 'minisearch';
import { entryUrl } from '../lib/paths.js';
import {
  createSearchIndex,
  searchEntries,
  type SearchDocument,
  type SearchHit,
} from '../lib/search-client.js';

interface WikiSearchProps {
  indexUrl: string;
  basePath: string;
  variant?: 'hero' | 'header';
}

// 同一ページ内の複数検索 UI（トップのヒーロー検索とヘッダー検索）でインデックス取得を共有キャッシュ
const sharedIndexCache = new Map<string, Promise<MiniSearch<SearchDocument>>>();

function loadSharedSearchIndex(indexUrl: string): Promise<MiniSearch<SearchDocument>> {
  const existing = sharedIndexCache.get(indexUrl);
  if (existing) return existing;

  const promise = fetch(indexUrl)
    .then((res) => {
      if (!res.ok) {
        throw new Error(`検索インデックスの読み込みに失敗しました (${res.status})`);
      }
      return res.json() as Promise<SearchDocument[]>;
    })
    .then((docs) => createSearchIndex(docs))
    .catch((err) => {
      sharedIndexCache.delete(indexUrl);
      throw err;
    });

  sharedIndexCache.set(indexUrl, promise);
  return promise;
}

export default function WikiSearch({
  indexUrl,
  basePath,
  variant = 'hero',
}: WikiSearchProps) {
  const isHeader = variant === 'header';
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const ensureIndex = useCallback(async (): Promise<MiniSearch<SearchDocument>> => {
    setLoading(true);
    setError(null);
    try {
      return await loadSharedSearchIndex(indexUrl);
    } finally {
      setLoading(false);
    }
  }, [indexUrl]);

  // ヘッダー版のみ: 外側クリック / Esc で閉じる、'/' または Ctrl/Cmd+K でフォーカス
  useEffect(() => {
    if (!isHeader) return;

    const onPointerDown = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        if (document.activeElement === inputRef.current) {
          inputRef.current?.blur();
        }
        return;
      }

      const target = e.target as HTMLElement | null;
      const isEditing =
        target !== null &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
        return;
      }

      if (!isEditing && e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };

    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [isHeader]);

  const handleChange = async (value: string) => {
    setQuery(value);
    const trimmed = value.trim();
    if (!trimmed) {
      setHits([]);
      setOpen(false);
      return;
    }

    setOpen(true);
    try {
      const idx = await ensureIndex();
      setHits(searchEntries(idx, trimmed, isHeader ? 12 : 25));
    } catch (err) {
      setError(err instanceof Error ? err.message : '検索中にエラーが発生しました');
    }
  };

  const handleClear = () => {
    setQuery('');
    setHits([]);
    setError(null);
    setOpen(false);
    inputRef.current?.focus();
  };

  const hasQuery = query.trim().length > 0;

  if (isHeader) {
    return (
      <div
        ref={containerRef}
        className="site-header-search"
        role="search"
        aria-label="ヘッダー辞典検索"
      >
        <div className="header-search-input-wrap">
          <input
            ref={inputRef}
            type="search"
            className="header-search-input"
            value={query}
            onFocus={() => {
              if (hasQuery) setOpen(true);
              void ensureIndex().catch(() => {});
            }}
            onChange={(e) => {
              void handleChange(e.target.value);
            }}
            placeholder="辞典を検索… (/)"
            aria-label="辞典内を検索"
          />
          {hasQuery && (
            <button
              type="button"
              className="header-search-clear"
              onClick={handleClear}
              aria-label="検索語をクリア"
            >
              ×
            </button>
          )}
        </div>

        {open && hasQuery && (
          <div className="header-search-dropdown" aria-live="polite">
            {loading && <p className="header-search-status">検索インデックスを読み込み中…</p>}
            {error && <p className="header-search-status search-error">{error}</p>}
            {!loading && !error && (
              <>
                <p className="header-search-status">
                  「{query.trim()}」: <strong>{hits.length}</strong> 件
                </p>
                {hits.length === 0 ? (
                  <p className="header-search-empty">該当する項目は見つかりませんでした。</p>
                ) : (
                  <ul className="header-search-hit-list">
                    {hits.map((hit) => (
                      <li key={hit.id} className="header-search-hit">
                        <a
                          href={entryUrl(hit.id, basePath)}
                          className="header-search-hit-link"
                          onClick={() => setOpen(false)}
                        >
                          <div className="header-search-hit-head">
                            <span className="header-search-hit-title">{hit.lemma}</span>
                            {(hit.reading || hit.altReadings.length > 0) && (
                              <span className="header-search-hit-reading">
                                {[hit.reading, ...hit.altReadings].filter(Boolean).join(' / ')}
                              </span>
                            )}
                            <span className="search-hit-cat">{hit.category}</span>
                            {hit.worldLabels.length > 0 && (
                              <span className="header-search-hit-world">
                                {hit.worldLabels.join(' / ')}
                              </span>
                            )}
                          </div>
                          {hit.excerpt && (
                            <p className="header-search-hit-excerpt">{hit.excerpt}</p>
                          )}
                        </a>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="wiki-search" role="search" aria-label="辞典内全文検索">
      <div className="search-input-wrap">
        <input
          ref={inputRef}
          type="search"
          className="search-input"
          value={query}
          onFocus={() => {
            void ensureIndex().catch(() => {});
          }}
          onChange={(e) => {
            void handleChange(e.target.value);
          }}
          placeholder="見出し語・読み・ルビ・本文から検索（例: ダンジョン、リビルド、アレン）"
          aria-label="辞典内を検索"
        />
        {hasQuery && (
          <button
            type="button"
            className="search-clear"
            onClick={handleClear}
            aria-label="検索語をクリア"
          >
            クリア
          </button>
        )}
      </div>

      {loading && hasQuery && <p className="search-status">検索インデックスを読み込み中…</p>}
      {error && <p className="search-status search-error">{error}</p>}

      {hasQuery && !loading && !error && (
        <div className="search-results" aria-live="polite">
          <p className="search-status">
            「{query.trim()}」の検索結果: <strong>{hits.length}</strong> 件
          </p>
          {hits.length === 0 ? (
            <p className="search-empty">該当する項目は見つかりませんでした。</p>
          ) : (
            <ul className="search-hit-list">
              {hits.map((hit) => (
                <li key={hit.id} className="search-hit-item">
                  <div className="search-hit-head">
                    <a href={entryUrl(hit.id, basePath)} className="search-hit-title">
                      {hit.lemma}
                    </a>
                    {(hit.reading || hit.altReadings.length > 0) && (
                      <span className="search-hit-reading">
                        {[hit.reading, ...hit.altReadings].filter(Boolean).join(' / ')}
                      </span>
                    )}
                    <span className="search-hit-cat">{hit.category}</span>
                  </div>
                  {hit.excerpt && <p className="search-hit-excerpt">{hit.excerpt}</p>}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
