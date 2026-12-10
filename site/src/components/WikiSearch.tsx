import { useCallback, useRef, useState } from 'react';
import type MiniSearch from 'minisearch';
import { entryUrl } from '../lib/paths.js';
import {
  createSearchIndex,
  searchEntries,
  type SearchDocument,
  type SearchHit,
} from '../lib/search.js';

interface WikiSearchProps {
  indexUrl: string;
  basePath: string;
}

export default function WikiSearch({ indexUrl, basePath }: WikiSearchProps) {
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const indexRef = useRef<MiniSearch<SearchDocument> | null>(null);
  const loadingPromiseRef = useRef<Promise<MiniSearch<SearchDocument>> | null>(null);

  const ensureIndex = useCallback(async (): Promise<MiniSearch<SearchDocument>> => {
    if (indexRef.current) return indexRef.current;
    if (loadingPromiseRef.current) return loadingPromiseRef.current;

    setLoading(true);
    setError(null);
    const promise = fetch(indexUrl)
      .then((res) => {
        if (!res.ok) {
          throw new Error(`検索インデックスの読み込みに失敗しました (${res.status})`);
        }
        return res.json() as Promise<SearchDocument[]>;
      })
      .then((docs) => {
        const idx = createSearchIndex(docs);
        indexRef.current = idx;
        return idx;
      })
      .finally(() => {
        setLoading(false);
      });

    loadingPromiseRef.current = promise;
    return promise;
  }, [indexUrl]);

  const handleChange = async (value: string) => {
    setQuery(value);
    const trimmed = value.trim();
    if (!trimmed) {
      setHits([]);
      return;
    }

    try {
      const idx = await ensureIndex();
      setHits(searchEntries(idx, trimmed, 25));
    } catch (err) {
      setError(err instanceof Error ? err.message : '検索中にエラーが発生しました');
    }
  };

  const handleClear = () => {
    setQuery('');
    setHits([]);
    setError(null);
  };

  const hasQuery = query.trim().length > 0;

  return (
    <div className="wiki-search" role="search" aria-label="辞典内全文検索">
      <div className="search-input-wrap">
        <input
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
                    {hit.reading && <span className="search-hit-reading">{hit.reading}</span>}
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
