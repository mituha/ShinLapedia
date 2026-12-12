import { describe, expect, it } from 'vitest';
import type { CommenterRecord } from '../../schema/commenter.js';
import {
  checkReaderCommentsAgainstRoster,
  extractCommentSigners,
} from '../lib/comment-checker.js';
import type { LoadedEntry } from '../lib/content-loader.js';

function makeEntry(id: string, body: string, world?: LoadedEntry['frontmatter']['world']): LoadedEntry {
  return {
    fileName: `${id}.md`,
    filePath: `/tmp/${id}.md`,
    frontmatter: {
      id,
      lemma: id,
      reading: '',
      category: '概念',
      tags: [],
      synonyms: [],
      antonyms: [],
      status: 'published',
      world,
      sources: [],
      updated_at: '2026-12-12',
    },
    body,
    raw: body,
    references: { links: [], images: [] },
  };
}

const ROSTER: CommenterRecord[] = [
  {
    id: 'cm-001',
    name: 'アッシュ',
    reading: 'あっしゅ',
    title: '情報屋',
    culture: 'fantasy-western',
    world: 'dungeon-pedia',
    persona: '情報屋',
    is_anonymous: false,
    name_refs: {},
    status: 'published',
  },
  {
    id: 'cm-005',
    name: '書見《ふみみ》マナ',
    reading: 'ふみみ まな',
    title: '司書',
    culture: 'ja-modern',
    world: 'dungeon-pedia',
    persona: '司書',
    is_anonymous: false,
    name_refs: {},
    status: 'published',
  },
  {
    id: 'cm-010',
    name: '猫乃わん太',
    reading: 'ねこの わんた',
    title: 'VTuber',
    culture: 'ja-modern',
    world: 'nekono-wanta',
    persona: '案内役',
    is_anonymous: false,
    name_refs: {},
    status: 'published',
  },
];

describe('scripts/lib/comment-checker', () => {
  it('閲覧者コメント節から署名を抽出できる', () => {
    const body = `## 概要\nテスト\n\n## 閲覧者コメント\n\n* なるほど -- 情報屋 アッシュ\n* 面白いね -- 司書 書見マナ\n\n## 追記メモ\n* メモ -- 対象外`;
    expect(extractCommentSigners(body)).toEqual(['情報屋 アッシュ', '司書 書見マナ']);
  });

  it('未登録署名を警告検出し、匿名表記は除外、他世界観コメントは情報として検出する', () => {
    const entries = [
      makeEntry(
        'ダンジョン',
        `## 閲覧者コメント\n* 便利だ -- 情報屋 アッシュ\n* 記録した -- 司書 書見マナ\n* わん！ -- VTuber 猫乃わん太\n* 内緒 -- 匿名希望の探索者\n* 誰？ -- 謎の旅人 ゼクス`,
        'dungeon-pedia',
      ),
      makeEntry(
        '汎用項目',
        `## 閲覧者コメント\n* わん！ -- VTuber 猫乃わん太`,
        'common',
      ),
    ];

    const res = checkReaderCommentsAgainstRoster(entries, ROSTER);
    expect(res.unregisteredSigners).toEqual([
      { fileName: 'ダンジョン.md', entryId: 'ダンジョン', signer: '謎の旅人 ゼクス' },
    ]);
    // 記事(dungeon-pedia) に 猫乃わん太(nekono-wanta) が書いた分のみ他世界観コメント扱い（common 記事は除外）
    expect(res.crossWorldComments).toEqual([
      {
        fileName: 'ダンジョン.md',
        entryId: 'ダンジョン',
        entryWorlds: ['dungeon-pedia'],
        commenterName: '猫乃わん太',
        commenterWorld: 'nekono-wanta',
      },
    ]);
  });

  it('複数 world を持つ記事はいずれかに一致すれば同世界観、どれにも一致しなければ他世界観情報として扱う', () => {
    const entries = [
      makeEntry(
        '迷宮管理者',
        `## 閲覧者コメント\n* なるほど -- 情報屋 アッシュ\n* わん！ -- VTuber 猫乃わん太`,
        ['dungeon-pedia', 'danmas-game'],
      ),
    ];

    const res = checkReaderCommentsAgainstRoster(entries, ROSTER);
    expect(res.unregisteredSigners).toEqual([]);
    // アッシュ(dungeon-pedia)は一致なので除外、猫乃わん太(nekono-wanta)のみ他世界観情報
    expect(res.crossWorldComments).toEqual([
      {
        fileName: '迷宮管理者.md',
        entryId: '迷宮管理者',
        entryWorlds: ['dungeon-pedia', 'danmas-game'],
        commenterName: '猫乃わん太',
        commenterWorld: 'nekono-wanta',
      },
    ]);
  });
});
