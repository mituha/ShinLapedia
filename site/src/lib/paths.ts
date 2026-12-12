const DEFAULT_BASE_PATH = '/ShinLapedia/';

/**
 * 末尾スラッシュ付きのベースパスを取得する
 */
export function getBasePath(override?: string): string {
  const raw = override ?? DEFAULT_BASE_PATH;
  const withLeading = raw.startsWith('/') ? raw : `/${raw}`;
  return withLeading.endsWith('/') ? withLeading : `${withLeading}/`;
}

/**
 * Wiki トップページの URL
 */
export function homeUrl(basePath?: string): string {
  return getBasePath(basePath);
}

/**
 * 個別記事ページの URL（日本語 ID を統一エンコード）
 */
export function entryUrl(id: string, basePath?: string): string {
  const normalized = id.normalize('NFC').trim();
  return `${getBasePath(basePath)}entries/${encodeURIComponent(normalized)}/`;
}

/**
 * カテゴリ別一覧ページの URL
 */
export function categoryUrl(category: string, basePath?: string): string {
  const normalized = category.normalize('NFC').trim();
  return `${getBasePath(basePath)}categories/${encodeURIComponent(normalized)}/`;
}

/**
 * タグ別一覧ページの URL
 */
export function tagUrl(tag: string, basePath?: string): string {
  const normalized = tag.normalize('NFC').trim();
  return `${getBasePath(basePath)}tags/${encodeURIComponent(normalized)}/`;
}

/**
 * 検索インデックス JSON の URL
 */
export function searchIndexUrl(basePath?: string): string {
  return `${getBasePath(basePath)}search-index.json`;
}

/**
 * 名前ジェネレーターページの URL
 */
export function nameGeneratorUrl(basePath?: string): string {
  return `${getBasePath(basePath)}tools/name-generator/`;
}

/**
 * 名前データ配布 JSON の URL
 */
export function nameDataUrl(basePath?: string): string {
  return `${getBasePath(basePath)}data/names.json`;
}

/**
 * 今日の項目・ランダム記事用 JSON の URL
 */
export function dailyEntriesUrl(basePath?: string): string {
  return `${getBasePath(basePath)}data/daily-entries.json`;
}
