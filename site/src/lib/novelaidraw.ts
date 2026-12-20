import { renderResult, type DiagramKind } from 'novelaidraw';

export interface RenderNovelaidrawOptions {
  caption?: string;
  /** 図種の上位上書き指定（フロントマター・本文先頭キーワード行より優先） */
  type?: DiagramKind;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * DSL の先頭 YAML frontmatter に theme / テーマ が明示指定されているか判定する
 */
export function hasExplicitThemeInDsl(code: string): boolean {
  const m = code.match(/^\s*---\r?\n([\s\S]*?)\r?\n---/);
  if (!m) return false;
  return /^\s*(?:theme|テーマ)\s*:/m.test(m[1]);
}

/**
 * novelaidraw DSL をビルド時に自己完結 SVG へ変換し、
 * 2 テーマ自動追従（sepia / dark）＋軽量ズーム・パン・拡大モーダル対応の <figure> HTML を返す
 */
export async function renderNovelaidrawFigureHtml(
  code: string,
  options: RenderNovelaidrawOptions = {},
): Promise<string> {
  const explicitTheme = hasExplicitThemeInDsl(code);
  const typeOption = options.type ? { type: options.type } : {};

  let stageInner = '';
  if (explicitTheme) {
    const res = await renderResult(code, typeOption);
    if (res.hasError) {
      console.warn(
        `[novelaidraw] 描画警告: ${res.diagnostics.map((d) => d.message).join(' / ')}`,
      );
    }
    stageInner = `<div class="novelaidraw-svg-single">${res.svg}</div>`;
  } else {
    const [paperRes, darkRes] = await Promise.all([
      renderResult(code, { ...typeOption, theme: 'sepia' }),
      renderResult(code, { ...typeOption, theme: 'dark' }),
    ]);
    if (paperRes.hasError) {
      console.warn(
        `[novelaidraw] 描画警告: ${paperRes.diagnostics.map((d) => d.message).join(' / ')}`,
      );
    }
    stageInner = [
      `<div class="novelaidraw-svg-paper">${paperRes.svg}</div>`,
      `<div class="novelaidraw-svg-dark">${darkRes.svg}</div>`,
    ].join('');
  }

  const captionHtml = options.caption
    ? `<figcaption class="novelaidraw-caption">${escapeHtml(options.caption)}</figcaption>`
    : '';

  return [
    `<figure class="novelaidraw-figure" data-novelaidraw-viewer>`,
    `<div class="novelaidraw-toolbar" role="toolbar" aria-label="図の表示操作">`,
    `<span class="novelaidraw-toolbar-hint">ドラッグで移動 / Ctrl+ホイールで拡大縮小</span>`,
    `<div class="novelaidraw-toolbar-actions">`,
    `<button type="button" class="novelaidraw-btn" data-nd-action="zoom-out" aria-label="縮小">－</button>`,
    `<span class="novelaidraw-zoom-label" data-nd-zoom-label>100%</span>`,
    `<button type="button" class="novelaidraw-btn" data-nd-action="zoom-in" aria-label="拡大">＋</button>`,
    `<button type="button" class="novelaidraw-btn" data-nd-action="reset" aria-label="表示をリセット">リセット</button>`,
    `<button type="button" class="novelaidraw-btn" data-nd-action="fullscreen" aria-label="全画面拡大表示">拡大</button>`,
    `</div>`,
    `</div>`,
    `<div class="novelaidraw-viewport" data-nd-viewport>`,
    `<div class="novelaidraw-stage" data-nd-stage>${stageInner}</div>`,
    `</div>`,
    captionHtml,
    `</figure>`,
  ].join('');
}
