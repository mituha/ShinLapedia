import { describe, expect, it } from 'vitest';
import { buildPersonDirectory, extractEntrySummary } from '../person-directory.js';
import type { WikiEntry } from '../wiki-data.js';

function makeEntry(
  id: string,
  overrides: Partial<WikiEntry['frontmatter']> = {},
  body = '',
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
    body,
    backlinks: [],
    resolvedWorks: [],
    prevEntry: null,
    nextEntry: null,
  };
}

describe('site/src/lib/person-directory', () => {
  it('概要節からリンク・ルビを除去した冒頭 1 文を抽出し、長すぎる場合は省略する', () => {
    const entry = makeEntry(
      '千鳥有碓',
      { reading: 'ちどりありうす' },
      `# 千鳥有碓\n\n## 概要\n[[妖精部隊(仮)]]の|主人公《しゅじんこう》ぱう。二文目はここには出ないぱう。\n\n## 性格\n明るい。`,
    );
    expect(extractEntrySummary(entry)).toBe('妖精部隊(仮)の主人公ぱう。');

    const longEntry = makeEntry(
      '長文人物',
      {},
      `## 概要\n${'あ'.repeat(100)}。`,
    );
    const short = extractEntrySummary(longEntry, 20);
    expect(short).toBe(`${'あ'.repeat(20)}…`);
  });

  it('世界観絞り込み・複数 world 配列対応・所属別グループ分け・双方向関係数順ソートができる', () => {
    const entries: WikiEntry[] = [
      makeEntry(
        '千鳥有碓',
        {
          reading: 'ちどりありうす',
          world: 'yousei-butai',
          profile: { affiliation: '神奈川探索者育成高校', role: '妖精部隊(仮)メンバー' },
          relations: [
            { target: '鴻鳥凛', type: 'ally', label: 'チームメイト' },
            { target: '八条鶫', type: 'ally', label: 'チームメイト' },
            { target: '千鳥有那', type: 'family', label: '妹' },
          ],
        },
        '## 概要\n主人公。',
      ),
      makeEntry(
        '鴻鳥凛',
        {
          reading: 'こうとりりん',
          world: 'yousei-butai',
          profile: { affiliation: '神奈川探索者育成高校', role: '探索者' },
          relations: [{ target: '八条鶫', type: 'ally', label: '仲間' }],
        },
        '## 概要\nヒロイン。',
      ),
      makeEntry(
        '千鳥有那',
        {
          reading: 'ちどりありな',
          world: 'yousei-butai',
          // profile 未整備（その他グループに入る）
        },
        '## 概要\n有碓の妹。',
      ),
      makeEntry(
        '猫乃わん太',
        {
          reading: 'ねこのわんた',
          world: ['nekono-wanta', 'yousei-butai'],
          profile: { affiliation: '案内役', role: 'VTuber' },
        },
        '## 概要\n複数世界観を渡り歩く案内役。',
      ),
      makeEntry(
        '概念項目',
        {
          category: '概念',
          world: 'yousei-butai',
        },
        '## 概要\n人物ではないので除外。',
      ),
    ];

    const youseiDir = buildPersonDirectory(entries, { worldId: 'yousei-butai' });
    expect(youseiDir.totalCount).toBe(4);
    // グループ順: 人数最多の「神奈川探索者育成高校」(2) → 「案内役」(1) → 「その他」(1・末尾固定)
    expect(youseiDir.groups.map((g) => g.affiliation)).toEqual([
      '神奈川探索者育成高校',
      '案内役',
      'その他',
    ]);

    // 神奈川探索者育成高校内: 千鳥有碓(関係数3) > 鴻鳥凛(千鳥有碓からの逆参照+八条鶫で関係数2)
    const school = youseiDir.groups[0]!;
    expect(school.members.map((m) => [m.id, m.relationCount])).toEqual([
      ['千鳥有碓', 3],
      ['鴻鳥凛', 2],
    ]);

    // 「その他」の千鳥有那も、千鳥有碓からの逆参照で関係数1がカウントされる
    expect(youseiDir.groups[2]!.members[0]).toMatchObject({
      id: '千鳥有那',
      affiliation: '',
      role: '',
      relationCount: 1,
      summary: '有碓の妹。',
    });

    // 複数 world 配列の猫乃わん太は nekono-wanta 側にも現れる
    const wantaDir = buildPersonDirectory(entries, { worldId: 'nekono-wanta' });
    expect(wantaDir.totalCount).toBe(1);
    expect(wantaDir.groups[0]!.members[0]!.id).toBe('猫乃わん太');

    // 該当人物 0 人の世界観では空を返す
    const emptyDir = buildPersonDirectory(entries, { worldId: 'millishira-trpg' });
    expect(emptyDir).toEqual({ totalCount: 0, groups: [] });
  });
});
