import { describe, expect, it } from 'vitest';
import { commenterRecordSchema } from '../../schema/commenter.js';

describe('schema/commenter', () => {
  it('正常な閲覧者プロフィールをパースできる', () => {
    const rec = commenterRecordSchema.parse({
      id: 'cm-001',
      name: 'アッシュ',
      reading: 'あっしゅ',
      title: '情報屋',
      culture: 'fantasy-western',
      world: 'dungeon-pedia',
      persona: '軽妙な砕け口調の情報屋',
      name_refs: { given_name_id: 'gn-144' },
    });
    expect(rec.id).toBe('cm-001');
    expect(rec.is_anonymous).toBe(false);
    expect(rec.status).toBe('published');
  });

  it('不正な ID や不正な name_refs 形式を拒否する', () => {
    expect(() =>
      commenterRecordSchema.parse({
        id: 'bad-001',
        name: 'テスト',
        title: '探索者',
        persona: 'テスト',
      }),
    ).toThrow();

    expect(() =>
      commenterRecordSchema.parse({
        id: 'cm-002',
        name: 'テスト',
        title: '探索者',
        persona: 'テスト',
        name_refs: { surname_id: 'invalid-id' },
      }),
    ).toThrow();

    expect(() =>
      commenterRecordSchema.parse({
        id: 'cm-003',
        name: 'テスト',
        title: '探索者',
        world: 'invalid-world-id',
        persona: 'テスト',
      }),
    ).toThrow();
  });
});
