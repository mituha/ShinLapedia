const DEFAULT_BASE_PATH = '/shinlapedia/';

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
