import { describe, expect, it } from 'vitest';
import { checkEntryStyle } from '../lib/style-checker.js';

describe('scripts/lib/style-checker', () => {
  it('「## 例文」節に「ぱう」が含まれていたら行番号付きで警告する', () => {
    const md = [
      '---',
      'id: テスト',
      'author: genja',
      '---',
      '',
      '# テスト',
      '',
      '## 概要',
      'これは概要ぱう。',
      '',
      '## 例文',
      '- 「これは通常の例文です」',
      '- 「これはぱうが入ってしまった例文ぱう」',
    ].join('\n');

    const warnings = checkEntryStyle(md, 'genja');
    expect(warnings).toHaveLength(1);
    expect(warnings[0]?.line).toBe(13);
    expect(warnings[0]?.message).toContain('例文');
  });

  it('author: genja の本文（説明）で「ぱう」語尾でない行や二重語尾を警告し、見出し・箇条書き・引用・リンク行は除外する', () => {
    const md = [
      '---',
      'id: テスト',
      'author: genja',
      '---',
      '',
      '## 概要',
      '概要は辞典文体で書く。語尾は付けない。',
      '',
      '## 説明',
      '正常な文ぱう。',
      '語尾が抜けている文です。',
      '二重になっている文だぱう。',
      '- 箇条書きは除外される',
      '> 引用も除外される',
      '[[関連用語]]',
      '説明も正常ぱう！',
    ].join('\n');

    const warnings = checkEntryStyle(md, 'genja');
    expect(warnings).toHaveLength(2);
    expect(warnings[0]?.line).toBe(11);
    expect(warnings[1]?.line).toBe(12);
    expect(warnings[1]?.message).toContain('二重語尾');
  });

  it('author 未指定の記事は本文語尾チェックの対象外（例文ぱうは検出）', () => {
    const md = [
      '---',
      'id: 常体記事',
      '---',
      '',
      '## 概要',
      'これは常体の説明である。',
      '',
      '## 例文',
      '- 「普通の例文だ」',
    ].join('\n');

    expect(checkEntryStyle(md, undefined)).toEqual([]);
  });

  it('author: nekono-wanta の本文で「わん」語尾をチェックする', () => {
    const md = [
      '---',
      'id: わん太記事',
      'author: nekono-wanta',
      '---',
      '',
      '## 概要',
      '概要は辞典文体で書く。',
      '',
      '## 解説',
      'これは正常だわん！',
      '語尾がない行です。',
      '不自然な接続だわんね。',
    ].join('\n');

    const warnings = checkEntryStyle(md, 'nekono-wanta');
    expect(warnings).toHaveLength(2);
    expect(warnings[0]?.line).toBe(11);
    expect(warnings[1]?.message).toContain('わんね');
  });

  it('「## フレーバーテキスト」節は通常文体のため語尾チェック対象外', () => {
    const md = [
      '---',
      'id: テスト',
      'author: genja',
      '---',
      '',
      '## 概要',
      '概要は辞典文体で書く。',
      '',
      '## 説明',
      '正常な文ぱう。',
      '',
      '## フレーバーテキスト',
      '',
      '> 「角の先が欠けた個体は、生き残った証拠である」――『迷宮生態図鑑』彼津野版',
      '彼津野では、第三迷宮の最深部に空を泳ぐ鮫が棲むという。',
    ].join('\n');

    expect(checkEntryStyle(md, 'genja')).toEqual([]);
  });

  it('author: merlin は辞典文体（常体）を許容し、ぱう／わん語尾の混入を警告する（Issue #424）', () => {
    const cleanMd = [
      '---',
      'id: 辞典記事',
      '---',
      '',
      '## 概要',
      '迷宮内で観測される特殊な現象である。',
      '',
      '## 説明',
      '魔素濃度の急激な上昇に伴って発生する。探索者ギルドでは警戒対象とされている。',
      '',
      '## 例文',
      '- 「警戒区域が拡大している」',
    ].join('\n');

    expect(checkEntryStyle(cleanMd, 'merlin')).toEqual([]);

    const mixedMd = [
      '---',
      'id: 混入記事',
      '---',
      '',
      '## 概要',
      'これは概要ぱう。',
      '',
      '## 説明',
      '通常は常体で記述する。',
      'うっかり語尾が混ざったわん。',
      '- 箇条書きは除外ぱう',
    ].join('\n');

    const warnings = checkEntryStyle(mixedMd, 'merlin');
    expect(warnings).toHaveLength(2);
    expect(warnings[0]?.line).toBe(6);
    expect(warnings[1]?.line).toBe(10);
    expect(warnings[0]?.message).toContain('author: merlin');
  });

  it('複数著者（contributors あり）の場合は文体混在（ぱう／わん残存＋常体追記）を許容し、破綻表現と例文ぱうのみ警告する', () => {
    const mixedAuthorsMd = [
      '---',
      'id: 共同修正記事',
      '---',
      '',
      '## 概要',
      'ダンジョン内で見つかる鉱石である。',
      '',
      '## 説明',
      '昔から探索者に使われてるんだわん。',
      '最新の研究では魔素伝導率が高いことが確認されている。',
      '魔道具の材料にもなるぱう！',
      '二重語尾は引き続きNGだぱう。',
      '不自然な接続もNGだわんね。',
      '',
      '## 例文',
      '- 「例文にぱうが混ざったら引き続きNGぱう」',
    ].join('\n');

    const warnings = checkEntryStyle(mixedAuthorsMd, 'nekono-wanta', {
      contributors: ['merlin', 'genja'],
    });
    expect(warnings).toHaveLength(3);
    expect(warnings[0]?.message).toContain('二重語尾');
    expect(warnings[1]?.message).toContain('わんね');
    expect(warnings[2]?.message).toContain('例文');
  });
});
