import { isErrorSvg } from 'novelaidraw';
import { describe, expect, it } from 'vitest';
import { renderEntryMarkdownAsync } from '../markdown.js';
import { hasExplicitThemeInDsl, renderNovelaidrawFigureHtml } from '../novelaidraw.js';
import { buildEntryRelationDsl, buildWorldRelationDsl } from '../relation-diagram.js';
import { stripMarkdownForSearch } from '../search.js';
import type { WikiEntry } from '../wiki-data.js';

function makePersonEntry(
  id: string,
  overrides: Partial<WikiEntry['frontmatter']> = {},
): WikiEntry {
  return {
    frontmatter: {
      id,
      lemma: id,
      reading: '',
      category: '人物',
      tags: [],
      synonyms: [],
      antonyms: [],
      status: 'published',
      sources: [],
      updated_at: '2026-12-12',
      ...overrides,
    },
    body: '',
    backlinks: [],
    resolvedWorks: [],
    prevEntry: null,
    nextEntry: null,
  };
}

describe('site/src/lib/novelaidraw & relation-diagram', () => {
  it('DSL の明示的な theme / テーマ 指定の有無を判定できる', () => {
    expect(hasExplicitThemeInDsl('---\ntitle: テスト\ntheme: light\n---\nrelation\na "A"')).toBe(true);
    expect(hasExplicitThemeInDsl('---\nタイトル: テスト\nテーマ: light\n---\nrelation\na "A"')).toBe(
      true,
    );
    expect(hasExplicitThemeInDsl('---\ntitle: テスト\n---\nrelation\na "A"')).toBe(false);
  });

  it('明示的な日本語テーマ指定時は単一 SVG コンテナを出力する', async () => {
    const dsl = `---\nタイトル: 単一テーマ図\nテーマ: light\n---\nrelation\na "アリス"`;
    const html = await renderNovelaidrawFigureHtml(dsl);
    expect(html).toContain('novelaidraw-svg-single');
    expect(html).not.toContain('novelaidraw-svg-dark');
    expect(isErrorSvg(html)).toBe(false);
  });

  it('既存図種（family / floor / plot）が回帰なく正常に SVG 描画される', async () => {
    const familyDsl = `---\ntitle: 家系図テスト\n---\nfamily\nfather "父"\nmother "母"\nchild "子"\nfather === mother\nfather -> child\nmother -> child`;
    const floorDsl = `---\ntitle: 間取り図テスト\n---\nfloor\nroom 玄関 size: 2x2\nroom 居間 size: 3x2\n玄関 -- 居間`;
    const plotDsl = `---\ntitle: プロット図テスト\n---\nplot\nscene 序章 {\n  event 旅立ち [who: アリス, at: 王都]\n}`;

    for (const dsl of [familyDsl, floorDsl, plotDsl]) {
      const html = await renderNovelaidrawFigureHtml(dsl);
      expect(html).toContain('<svg');
      expect(isErrorSvg(html)).toBe(false);
    }
  });

  it('novelaidraw v0.21〜v0.23 の間取り図新機能（円形部屋・16方位・align）を正常に描画できる', async () => {
    const floorV23Dsl = [
      '---',
      'title: 円形広場と商店街',
      'align: even',
      '---',
      'floor',
      'room plaza "中央広場" [shape: circle, size: 4x4]',
      'room north_street "北通り" [size: 2x3]',
      'room east_shop "東店" [size: 2x2]',
      'room west_shop "西店" [size: 2x2]',
      'plaza -- north_street [dir: NNE]',
      'north_street -- east_shop [dir: E]',
      'north_street -- west_shop [dir: W]',
    ].join('\n');

    const html = await renderNovelaidrawFigureHtml(floorV23Dsl);
    expect(html).toContain('novelaidraw-svg-paper');
    expect(html).toContain('novelaidraw-svg-dark');
    expect(html).toContain('<svg');
    expect(isErrorSvg(html)).toBe(false);
  });

  it('novelaidraw v0.24 の複数円形部屋連結と建築廊下（distance/route）を正常に描画できる', async () => {
    const floorV24Dsl = [
      '---',
      'title: 迷宮の円形広間と廊下',
      'route: orthogonal',
      '---',
      'floor',
      'room hub1 "第一広間" [shape: circle, size: 3x3]',
      'room hub2 "第二広間" [shape: circle, size: 3x3]',
      'room vault "宝物庫" [size: 2x2]',
      'hub1 -- hub2 [dir: E, distance: 2]',
      'hub2 -- vault [dir: S, distance: 1]',
    ].join('\n');

    const html = await renderNovelaidrawFigureHtml(floorV24Dsl);
    expect(html).toContain('novelaidraw-svg-paper');
    expect(html).toContain('novelaidraw-svg-dark');
    expect(html).toContain('<svg');
    expect(isErrorSvg(html)).toBe(false);
  });

  it('novelaidraw v0.24.2 のプロット図（複数行イベント統合・長文自動折り返し）を正常に描画できる', async () => {
    const plotV242Dsl = [
      'plot',
      'track hero "主人公"',
      'track rival "ライバル"',
      'event e1 "迷宮突入と最初の邂逅で長めの説明テキストが折り返される確認"',
      'hero -> e1 : "第一行目の行動説明"',
      'hero -> e1 : "第二行目の補足説明"',
      'rival -> e1 : "別視点からの合流"',
    ].join('\n');

    const html = await renderNovelaidrawFigureHtml(plotV242Dsl);
    expect(html).toContain('novelaidraw-svg-paper');
    expect(html).toContain('novelaidraw-svg-dark');
    expect(html).toContain('<svg');
    expect(isErrorSvg(html)).toBe(false);
  });

  it('新図種（map / panel / radar）を正常に 2 テーマ対応 SVG へ描画できる', async () => {
    const mapDsl = [
      '---',
      'title: 王国周辺地図',
      '---',
      'map',
      'place capital "王都" [latlng: "35.68, 139.76"]',
      'place port "港町" [latlng: "35.44, 139.64"]',
      'capital -- port : "街道"',
    ].join('\n');

    const panelDsl = [
      '---',
      'title: スキルパネル',
      'shape: hex',
      '---',
      'panel',
      'root "基礎魔術"',
      'fire "火球"',
      'root --> fire',
    ].join('\n');

    const radarDsl = [
      '---',
      'title: ステータス',
      'max: 10',
      '---',
      'radar',
      'wanta "猫乃わん太" [color: "#e53935"] {',
      '  力: 9',
      '  魔力: 10',
      '  精神力: 10',
      '  魅力: 8',
      '  運: 5',
      '}',
    ].join('\n');

    for (const dsl of [mapDsl, panelDsl, radarDsl]) {
      const html = await renderNovelaidrawFigureHtml(dsl);
      expect(html).toContain('novelaidraw-svg-paper');
      expect(html).toContain('novelaidraw-svg-dark');
      expect(html).toContain('<svg');
      expect(isErrorSvg(html)).toBe(false);
    }
  });

  it('フロントマター type 指定および TS API 上位オプション { type } で先頭キーワード行を省略描画できる', async () => {
    const fmTypedPanel = [
      '---',
      'title: パネル（フロントマター指定）',
      '図種: パネル',
      '---',
      'a "起点"',
      'b "派生"',
      'a --> b',
    ].join('\n');
    const fmHtml = await renderNovelaidrawFigureHtml(fmTypedPanel);
    expect(fmHtml).toContain('<svg');
    expect(isErrorSvg(fmHtml)).toBe(false);

    const upperTypedRadar = ['力: 8', '魔力: 9', '素早さ: 7', '運: 6'].join('\n');
    const upperHtml = await renderNovelaidrawFigureHtml(upperTypedRadar, { type: 'radar' });
    expect(upperHtml).toContain('<svg');
    expect(isErrorSvg(upperHtml)).toBe(false);
  });

  it('Markdown 内の ```radar / ```novelaid-radar / ```novelaid ブロックを SVG 展開し検索抜粋から除外する', async () => {
    const md = [
      '## 能力値',
      '',
      '```radar',
      '---',
      'タイトル: "わん太ステータス"',
      '名前: "わん太"',
      '---',
      '力: 9',
      '魔力: 10',
      '精神力: 10',
      '運: 5',
      '```',
      '',
      '```novelaid',
      '---',
      'type: map',
      'title: 周辺地図',
      '---',
      'place 王都',
      'place 迷宮',
      '王都 -- 迷宮',
      '```',
      '',
      '本文テキスト。',
    ].join('\n');

    const html = await renderEntryMarkdownAsync(md, {
      lemma: 'テスト',
      publishedIds: new Set(),
      basePath: '/ShinLapedia/',
    });
    expect(html.match(/class="novelaidraw-figure"/g)).toHaveLength(2);
    expect(isErrorSvg(html)).toBe(false);
    expect(html).toContain('本文テキスト。');

    const plain = stripMarkdownForSearch(md, 'テスト');
    expect(plain).toContain('わん太ステータス');
    expect(plain).toContain('周辺地図');
    expect(plain).toContain('本文テキスト');
    expect(plain).not.toContain('魔力: 10');
    expect(plain).not.toContain('王都 -- 迷宮');
  });

  it('novelaidraw DSL から sepia/dark 2 テーマ対応 SVG とズーム・パン UI を生成できる', async () => {
    const dsl = `---\ntitle: テスト相関図\n---\nrelation\na "アリス" [role: "勇者"]\nb "ボブ" [role: "魔法使い"]\na --> b : "信頼" [type: trust]`;
    const html = await renderNovelaidrawFigureHtml(dsl);
    expect(html).toContain('data-novelaidraw-viewer');
    expect(html).toContain('novelaidraw-svg-paper');
    expect(html).toContain('novelaidraw-svg-dark');
    expect(html).toContain('<svg');
    expect(html).toContain('data-nd-action="fullscreen"');
  });

  it('Markdown 内の ```novelaidraw ブロックを SVG へ展開し、検索抜粋には生 DSL を残さない', async () => {
    const md = `## 関係図\n\n\`\`\`novelaidraw\n---\ntitle: 妖精部隊相関図\n---\nrelation\na "千鳥有碓"\nb "鴻鳥凛"\na --> b : "チームメイト" [type: ally]\n\`\`\`\n\n補足説明テキスト。`;
    const html = await renderEntryMarkdownAsync(md, {
      lemma: 'テスト',
      publishedIds: new Set(),
      basePath: '/ShinLapedia/',
    });
    expect(html).toContain('class="novelaidraw-figure"');
    expect(html).toContain('<svg');
    expect(html).toContain('補足説明テキスト。');

    const plain = stripMarkdownForSearch(md, 'テスト');
    expect(plain).toContain('妖精部隊相関図');
    expect(plain).toContain('補足説明テキスト');
    expect(plain).not.toContain('a --> b');
  });

  it('frontmatter.relations から人物相関図 DSL および世界観全体相関図 DSL を生成できる', async () => {
    const arius = makePersonEntry('千鳥有碓', {
      world: 'yousei-butai',
      profile: { role: '妖精部隊(仮)メンバー' },
      relations: [
        { target: '鴻鳥凛', type: 'ally', label: 'チームメイト' },
        { target: '千鳥有那', type: 'family', label: '妹' },
      ],
    });
    const rin = makePersonEntry('鴻鳥凛', {
      world: 'yousei-butai',
      profile: { role: '探索者' },
      relations: [{ target: '千鳥有碓', type: 'trust', label: '相棒' }],
    });

    const map = new Map<string, WikiEntry>([
      ['千鳥有碓', arius],
      ['鴻鳥凛', rin],
    ]);

    const entryDsl = buildEntryRelationDsl(arius, map);
    expect(entryDsl).not.toBeNull();
    expect(entryDsl).toContain('千鳥有碓');
    expect(entryDsl).toContain('鴻鳥凛');
    expect(entryDsl).toContain('相棒'); // 相手記事からの 1-hop 逆向き関係も自動補完

    const entrySvg = await renderNovelaidrawFigureHtml(entryDsl!);
    expect(entrySvg).toContain('<svg');

    const worldDsl = buildWorldRelationDsl('yousei-butai', '妖精部隊', [arius, rin]);
    expect(worldDsl).not.toBeNull();
    expect(worldDsl).toContain('妖精部隊 人物相関図');
  });
});
