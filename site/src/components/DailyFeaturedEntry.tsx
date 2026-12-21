import { useCallback, useEffect, useRef, useState } from 'react';
import {
  getJstDateKey,
  pickDailyEntry,
  pickRandomEntry,
  type DailyEntryItem,
} from '../lib/daily-entry.js';
import { categoryUrl, entryUrl } from '../lib/paths.js';

export interface DailyFeaturedEntryProps {
  initialItem: DailyEntryItem;
  initialDateKey: string;
  dataUrl: string;
  basePath: string;
}

export default function DailyFeaturedEntry({
  initialItem,
  initialDateKey,
  dataUrl,
  basePath,
}: DailyFeaturedEntryProps) {
  const [item, setItem] = useState<DailyEntryItem>(initialItem);
  const [dailyItem, setDailyItem] = useState<DailyEntryItem>(initialItem);
  const [dateKey, setDateKey] = useState<string>(initialDateKey);
  const [isRandomMode, setIsRandomMode] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const cacheRef = useRef<DailyEntryItem[] | null>(null);
  const inflightRef = useRef<Promise<DailyEntryItem[]> | null>(null);

  const loadAllItems = useCallback(async (): Promise<DailyEntryItem[]> => {
    if (cacheRef.current) return cacheRef.current;
    if (!inflightRef.current) {
      inflightRef.current = fetch(dataUrl)
        .then((res) => {
          if (!res.ok) {
            throw new Error(`HTTP ${res.status}`);
          }
          return res.json() as Promise<DailyEntryItem[]>;
        })
        .then((data) => {
          cacheRef.current = Array.isArray(data) ? data : [];
          return cacheRef.current;
        })
        .finally(() => {
          inflightRef.current = null;
        });
    }
    return inflightRef.current;
  }, [dataUrl]);

  // ビルド日と現在の日付（JST）が異なる場合、クライアント側で当日の項目へ自動更新する
  useEffect(() => {
    const todayKey = getJstDateKey();
    if (todayKey === initialDateKey) return;

    let cancelled = false;
    setDateKey(todayKey);
    loadAllItems()
      .then((allItems) => {
        if (cancelled) return;
        const picked = pickDailyEntry(allItems, todayKey);
        if (picked) {
          setDailyItem(picked);
          setItem((prev) => (prev.id === initialItem.id ? picked : prev));
        }
      })
      .catch(() => {
        // 通信失敗時はビルド時の項目をそのまま維持する
      });

    return () => {
      cancelled = true;
    };
  }, [initialDateKey, initialItem.id, loadAllItems]);

  const handlePickRandom = useCallback(async () => {
    setLoadError(null);
    setIsLoading(true);
    try {
      const allItems = await loadAllItems();
      const next = pickRandomEntry(allItems, item.id);
      if (next) {
        setItem(next);
        setIsRandomMode(true);
      }
    } catch {
      setLoadError('データの読み込みに失敗しました。時間をおいて再度お試しください。');
    } finally {
      setIsLoading(false);
    }
  }, [item.id, loadAllItems]);

  const handleResetDaily = useCallback(() => {
    setLoadError(null);
    setItem(dailyItem);
    setIsRandomMode(false);
  }, [dailyItem]);

  const remainingBacklinks = Math.max(0, item.backlinkCount - item.backlinks.length);

  return (
    <section
      className="daily-entry-section"
      aria-labelledby="heading-daily-entry"
      data-daily-mode={isRandomMode ? 'random' : 'daily'}
      data-daily-id={item.id}
    >
      <div className="daily-entry-header">
        <div className="daily-entry-heading-group">
          <h2 id="heading-daily-entry" className="daily-entry-heading">
            {isRandomMode ? 'ランダム項目' : '今日の項目'}
          </h2>
          <span className="daily-entry-date">
            {isRandomMode ? '引き直し表示中' : `${dateKey}（JST）`}
          </span>
        </div>

        <div className="daily-entry-actions">
          {isRandomMode && (
            <button
              type="button"
              className="daily-entry-btn daily-entry-btn-secondary"
              data-daily-action="reset"
              onClick={handleResetDaily}
            >
              今日の項目に戻る
            </button>
          )}
          <button
            type="button"
            className="daily-entry-btn"
            data-daily-action="random"
            onClick={handlePickRandom}
            disabled={isLoading}
          >
            {isLoading ? '読み込み中…' : '別の項目を見る'}
          </button>
        </div>
      </div>

      {loadError && (
        <p className="daily-entry-error" role="status">
          {loadError}
        </p>
      )}

      <article className="daily-entry-card">
        <div className="daily-entry-title-block">
          {(item.reading || (item.altReadings && item.altReadings.length > 0)) && (
            <p className="daily-entry-reading">
              {[item.reading, ...(item.altReadings ?? [])].filter(Boolean).join(' / ')}
            </p>
          )}
          <h3 className="daily-entry-lemma">
            <a href={entryUrl(item.id, basePath)}>{item.lemma}</a>
          </h3>

          <div className="daily-entry-meta">
            <a href={categoryUrl(item.category, basePath)} className="category-badge">
              {item.category}
            </a>
            {item.worlds.map((world) =>
              world.entryId ? (
                <a
                  key={world.id}
                  href={entryUrl(world.entryId, basePath)}
                  className="world-badge world-badge-link"
                >
                  {world.label}
                </a>
              ) : (
                <span key={world.id} className="world-badge">
                  {world.label}
                </span>
              ),
            )}
            {item.commentCount > 0 && (
              <a
                href={`${entryUrl(item.id, basePath)}#閲覧者コメント`}
                className="daily-entry-comment-badge"
              >
                閲覧者コメント {item.commentCount} 件
              </a>
            )}
          </div>

          {item.synonyms.length > 0 && (
            <p className="daily-entry-synonyms">
              <span className="daily-entry-synonyms-label">類義語・別名:</span>{' '}
              {item.synonyms.join(' / ')}
            </p>
          )}
        </div>

        {item.excerpt && <p className="daily-entry-excerpt">{item.excerpt}</p>}

        {(item.relatedLinks.length > 0 || item.backlinks.length > 0) && (
          <div className="daily-entry-explore">
            {item.relatedLinks.length > 0 && (
              <div className="daily-entry-link-group">
                <span className="daily-entry-link-label">関連項目</span>
                <ul className="daily-entry-link-list">
                  {item.relatedLinks.map((link) => (
                    <li key={link.id}>
                      <a href={entryUrl(link.id, basePath)} className="daily-entry-chip">
                        {link.lemma}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {item.backlinks.length > 0 && (
              <div className="daily-entry-link-group">
                <span className="daily-entry-link-label">
                  この項目を参照している記事（{item.backlinkCount} 件）
                </span>
                <ul className="daily-entry-link-list">
                  {item.backlinks.map((link) => (
                    <li key={link.id}>
                      <a href={entryUrl(link.id, basePath)} className="daily-entry-chip">
                        {link.lemma}
                      </a>
                    </li>
                  ))}
                  {remainingBacklinks > 0 && (
                    <li>
                      <a
                        href={`${entryUrl(item.id, basePath)}#section-backlinks`}
                        className="daily-entry-chip daily-entry-chip-more"
                      >
                        ほか {remainingBacklinks} 件 →
                      </a>
                    </li>
                  )}
                </ul>
              </div>
            )}
          </div>
        )}

        <div className="daily-entry-footer">
          <a href={entryUrl(item.id, basePath)} className="daily-entry-readmore">
            記事全文を読む →
          </a>
          {item.hints.length > 0 && (
            <p className="daily-entry-hints" title="設定の深掘り・加筆の目安">
              深掘りメモ: {item.hints.join(' / ')}
            </p>
          )}
        </div>
      </article>
    </section>
  );
}
