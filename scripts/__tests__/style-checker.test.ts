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
});
