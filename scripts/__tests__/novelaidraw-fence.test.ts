import { validate as validateNovelaidraw } from 'novelaidraw';
import { describe, expect, it } from 'vitest';
import {
  extractNovelaidrawBlocks,
  extractNovelaidrawTitleFromDsl,
  replaceNovelaidrawBlocks,
} from '../../schema/novelaidraw-fence.js';

describe('schema/novelaidraw-fence', () => {
  it('対応 6 言語タグを抽出し、novel や非対象コードブロック・入れ子例示を除外する', () => {
    const md = [
      '# テスト記事',
      '',
      '```novelaidraw',
      'relation',
      'a "アリス"',
      '```',
      '',
      '```novelaid',
      'family',
      'a "父"',
      '```',
      '',
      '```ndraw',
      'floor',
      'room 書斎',
      '```',
      '',
      '```novelaid-draw',
      'plot',
      'scene 序章',
      '```',
      '',
      '```radar',
      '力: 9',
      '魔力: 10',
      '運: 5',
      '```',
      '',
      '```novelaid-radar',
      '---',
      'タイトル: "ステータス"',
      '---',
      '力: 8',
      '魔力: 7',
      '運: 6',
      '```',
      '',
      '```novel',
      'これは小説本文の引用ブロック。',
      '```',
      '',
      '```',
      '言語タグなしの鑑定風ブロック',
      '```',
      '',
      '````markdown',
      '```novelaidraw',
      'relation',
      'nested "入れ子例示"',
      '```',
      '````',
    ].join('\n');

    const blocks = extractNovelaidrawBlocks(md);
    expect(blocks.map((b) => b.language)).toEqual([
      'novelaidraw',
      'novelaid',
      'ndraw',
      'novelaid-draw',
      'radar',
      'novelaid-radar',
    ]);
    expect(blocks[0].overrideType).toBeUndefined();
    expect(blocks[0].fenceStartLine).toBe(3);
    expect(blocks[0].contentStartLine).toBe(4);
    expect(blocks[4].overrideType).toBe('radar');
    expect(blocks[5].overrideType).toBe('radar');
  });

  it('replaceNovelaidrawBlocks で対象ブロックのみ置換し、0 件時は元文字列を保持する', () => {
    const plain = '通常本文のみ\n\n```\n鑑定結果\n```';
    expect(replaceNovelaidrawBlocks(plain, () => 'REPLACED')).toBe(plain);

    const withRadar = ['前文', '', '```radar', '力: 9', '魔力: 8', '運: 7', '```', '', '後文'].join(
      '\n',
    );
    const replaced = replaceNovelaidrawBlocks(
      withRadar,
      (block, idx) => `BLOCK_${idx}_${block.overrideType}`,
    );
    expect(replaced).toBe(['前文', '', 'BLOCK_0_radar', '', '後文'].join('\n'));
  });

  it('フロントマターから title / タイトル を引用符除去して抽出できる', () => {
    expect(extractNovelaidrawTitleFromDsl('---\ntitle: "勇者一行"\n---\nrelation')).toBe('勇者一行');
    expect(extractNovelaidrawTitleFromDsl("---\nタイトル: 'ステータス'\n---\n力: 9")).toBe(
      'ステータス',
    );
    expect(extractNovelaidrawTitleFromDsl('relation\na "アリス"')).toBeUndefined();
  });

  it('novelaidraw.validate() と連携して新図種・type 指定・構文エラー行番号を検証できる', () => {
    const validMd = [
      '```radar',
      '---',
      'title: "ステータス"',
      '名前: "わん太"',
      '---',
      '力: 9',
      '魔力: 10',
      '運: 5',
      '```',
      '',
      '```novelaid',
      '---',
      '図種: 地図',
      '---',
      'place 王都',
      'place 港町',
      '王都 -- 港町 : "街道"',
      '```',
    ].join('\n');

    const validBlocks = extractNovelaidrawBlocks(validMd);
    expect(validBlocks).toHaveLength(2);
    for (const b of validBlocks) {
      const diags = validateNovelaidraw(
        b.code,
        b.overrideType ? { type: b.overrideType } : undefined,
      );
      expect(diags).toEqual([]);
    }

    // 軸数不足（3 軸未満）の radar エラーが Markdown 絶対行番号付きで検出されること
    const invalidMd = ['# 見出し', '', '```radar', '力: 9', '魔力: 10', '```'].join('\n');
    const [invalidBlock] = extractNovelaidrawBlocks(invalidMd);
    const diags = validateNovelaidraw(invalidBlock.code, { type: invalidBlock.overrideType });
    expect(diags.length).toBeGreaterThan(0);
    expect(invalidBlock.contentStartLine + diags[0].line - 1).toBeGreaterThanOrEqual(4);
  });
});
