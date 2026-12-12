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
  it('DSL の明示的な theme 指定の有無を判定できる', () => {
    expect(hasExplicitThemeInDsl('---\ntitle: テスト\ntheme: light\n---\nrelation\na "A"')).toBe(true);
    expect(hasExplicitThemeInDsl('---\ntitle: テスト\n---\nrelation\na "A"')).toBe(false);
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
