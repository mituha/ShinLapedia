import { describe, expect, it } from 'vitest';
import { applyRubyToHtml, extractRubyText, stripRuby } from '../ruby.js';

describe('site/src/lib/ruby (novelaid-ruby wrapper)', () => {
  it('パイプあり・パイプなしルビと傍点を HTML に変換する', () => {
    const html = '<p>|万象言海《ばんしょうげんかい》と迷宮《ダンジョン》の《《秘密》》</p>';
    expect(applyRubyToHtml(html)).toBe(
      '<p><ruby>万象言海<rt>ばんしょうげんかい</rt></ruby>と<ruby>迷宮<rt>ダンジョン</rt></ruby>の<span class="bouten">秘密</span></p>',
    );
  });

  it('<a> タグ内のテキストをルビ変換しつつ href 属性を壊さない', () => {
    const html = '<p><a href="/shinlapedia/entries/test/" title="迷宮《ダンジョン》">迷宮《ダンジョン》再構築《リビルド》</a></p>';
    expect(applyRubyToHtml(html)).toBe(
      '<p><a href="/shinlapedia/entries/test/" title="迷宮《ダンジョン》"><ruby>迷宮<rt>ダンジョン</rt></ruby><ruby>再構築<rt>リビルド</rt></ruby></a></p>',
    );
  });

  it('<code> と <pre> ブロック内のルビ記法を変換せず保護する', () => {
    const html =
      '<p>本文の漢字《かんじ》と<code>|保護《ほご》</code></p><pre><code>迷宮《ダンジョン》</code></pre>';
    expect(applyRubyToHtml(html)).toBe(
      '<p>本文の<ruby>漢字<rt>かんじ</rt></ruby>と<code>|保護《ほご》</code></p><pre><code>迷宮《ダンジョン》</code></pre>',
    );
  });

  it('novelaid-ruby の stripRuby と extractRubyText が利用できる', () => {
    expect(stripRuby('|万象言海《ばんしょうげんかい》')).toBe('万象言海');
    expect(extractRubyText('|万象言海《ばんしょうげんかい》の迷宮《ダンジョン》')).toBe(
      'ばんしょうげんかい ダンジョン',
    );
  });
});
