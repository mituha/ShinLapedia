import { extractRubyText, stripRuby, transformToHtml } from 'novelaid-ruby';

export { extractRubyText, stripRuby, transformToHtml };

/**
 * HTML 文字列のうち、<pre>・<code> ブロックおよび HTML タグ（属性含む）を保護し、
 * テキストノード相当部分のみに novelaid-ruby のルビ・傍点変換を適用する
 */
export function applyRubyToHtml(html: string): string {
  if (!html) return '';

  // <pre>...</pre>、<code>...</code>、または任意の HTML タグ <...> をトークンとして分離
  const tokenRegex = /(<pre\b[^>]*>[\s\S]*?<\/pre>|<code\b[^>]*>[\s\S]*?<\/code>|<[^>]+>)/gi;
  const parts = html.split(tokenRegex);

  return parts
    .map((part, index) => {
      // 奇数インデックスは正規表現のキャプチャグループ（保護対象のタグ／コード領域）
      if (index % 2 === 1) {
        return part;
      }
      return transformToHtml(part);
    })
    .join('');
}
