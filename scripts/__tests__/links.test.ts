import { describe, expect, it } from 'vitest';
import { extractReferences } from '../../schema/links.js';

describe('schema/links', () => {
  it('WikiLink と Markdown 相対リンク（ルビ付き含む）を両方抽出できる', () => {
    const md = `
# 彼津野第三迷宮

- [[迷宮核]]
- [[探索者ギルド|ギルド]]
- [迷宮《ダンジョン》再構築《リビルド》](迷宮再構築.md)
- [魔物《モンスター》](./魔物.md#生態)
- [外部サイト](https://example.com)
`;
    const refs = extractReferences(md);
    expect(refs.links.map((l) => ({ target: l.target, kind: l.kind }))).toEqual([
      { target: '迷宮核', kind: 'wikilink' },
      { target: '探索者ギルド', kind: 'wikilink' },
      { target: '迷宮再構築', kind: 'markdown' },
      { target: '魔物', kind: 'markdown' },
    ]);
  });

  it('埋め込み画像（![[...]] と ![alt](...)）をリンクと区別して抽出する', () => {
    const md = `
![[dungeon-map.png]]
![地図](./images/map.png)
![外部画像](https://example.com/a.png)
`;
    const refs = extractReferences(md);
    expect(refs.links).toHaveLength(0);
    expect(refs.images.map((i) => ({ target: i.target, kind: i.kind }))).toEqual([
      { target: 'dungeon-map.png', kind: 'wikilink-embed' },
      { target: 'images/map.png', kind: 'markdown-image' },
    ]);
  });

  it('コードブロックおよびインラインコード内のリンク記法を無視する', () => {
    const md = [
      '本文の [[有効リンク]] です。',
      'インラインコード内の `[[無視されるリンク]]` と `[無視](無視.md)`。',
      '```markdown',
      '[[コードブロック内リンク]]',
      '[ブロック内](ブロック内.md)',
      '```',
    ].join('\n');

    const refs = extractReferences(md);
    expect(refs.links.map((l) => l.target)).toEqual(['有効リンク']);
  });
});
