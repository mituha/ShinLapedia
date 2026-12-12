import { describe, expect, it } from 'vitest';
import { entryFrontmatterSchema } from '../../schema/entry.js';
import { personProfileRows } from '../../schema/person.js';

const base = {
  id: '千鳥有碓',
  lemma: '千鳥有碓',
  reading: 'ちどりありうす',
  category: '人物',
  status: 'published',
  author: 'genja',
  world: 'yousei-butai',
  updated_at: '2026-12-12',
} as const;

describe('schema/person（人物記事フォーマット）', () => {
  it('profile / relations を含む frontmatter をパースできる', () => {
    const parsed = entryFrontmatterSchema.parse({
      ...base,
      profile: {
        grade: '高校二年生',
        affiliation: '横浜県立神奈川探索者育成高校',
        role: '妖精部隊(仮)メンバー',
        appearance: '赤い髪（元は赤みがかった茶色）',
        aliases: ['アリウス', 'アリっち'],
      },
      relations: [
        {
          target: '鴻鳥凛',
          type: 'ally',
          label: '命の恩人・チームメイト',
          call: ['凛'],
          called: ['アリウス君'],
        },
        { target: '千鳥有那', type: 'family', label: '妹' },
        { target: '赤部爛', label: '担任教師' },
      ],
    });

    expect(parsed.profile?.grade).toBe('高校二年生');
    expect(parsed.relations).toHaveLength(3);
    expect(parsed.relations?.[0]?.called).toEqual(['アリウス君']);
  });

  it('統制値外の relations[].type を拒否する', () => {
    expect(() =>
      entryFrontmatterSchema.parse({
        ...base,
        relations: [{ target: '鴻鳥凛', type: 'friend' }],
      }),
    ).toThrow();
  });

  it('call / called が文字列配列でない場合を拒否する', () => {
    expect(() =>
      entryFrontmatterSchema.parse({
        ...base,
        relations: [{ target: '鴻鳥凛', call: '凛' }],
      }),
    ).toThrow();
  });

  it('profile / relations の未知キーを拒否する', () => {
    expect(() =>
      entryFrontmatterSchema.parse({ ...base, profile: { nickname: 'アリっち' } }),
    ).toThrow();
    expect(() =>
      entryFrontmatterSchema.parse({
        ...base,
        relations: [{ target: '鴻鳥凛', note: 'メモ' }],
      }),
    ).toThrow();
  });

  it('personProfileRows は表示順にラベル付き行を返し、未設定項目を除く', () => {
    const rows = personProfileRows({
      aliases: ['アリウス', 'アリっち'],
      grade: '高校二年生',
      appearance: '赤い髪',
    });
    expect(rows.map((r) => r.label)).toEqual(['学年', '外見', '別名']);
    expect(rows[2]?.value).toBe('アリウス、アリっち');
    expect(personProfileRows(undefined)).toEqual([]);
  });
});
