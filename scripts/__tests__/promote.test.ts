import { describe, expect, it } from 'vitest';
import { promoteEntryMarkdown, promoteNameJsonl } from '../lib/promote.js';

describe('promoteEntryMarkdown', () => {
  it('draft の Wiki 記事を published へ昇格し updated_at を更新する', () => {
    const input = [
      '---',
      'id: ステータス',
      'lemma: ステータス',
      'reading: すてーたす',
      'category: 概念',
      'tags:',
      '  - ダンジョン',
      'status: draft',
      'updated_at: "2026-12-09"',
      '---',
      '',
      '# ステータス',
      '本文テスト',
      '',
    ].join('\n');

    const result = promoteEntryMarkdown(input, '2026-12-10');
    expect(result.changed).toBe(true);
    expect(result.previousStatus).toBe('draft');
    expect(result.updated).toContain('status: published');
    expect(result.updated).toContain('updated_at: "2026-12-10"');
    expect(result.updated).toContain('本文テスト');
  });

  it('すでに published の記事は変更しない', () => {
    const input = [
      '---',
      'id: 迷宮',
      'lemma: 迷宮',
      'reading: めいきゅう',
      'category: 地名',
      'status: published',
      'updated_at: "2026-12-09"',
      '---',
      '',
      '# 迷宮',
    ].join('\n');

    const result = promoteEntryMarkdown(input, '2026-12-10');
    expect(result.changed).toBe(false);
    expect(result.updated).toBe(input);
  });
});

describe('promoteNameJsonl', () => {
  it('指定 ID の draft レコードのみを published へ昇格する', () => {
    const line1 = JSON.stringify({
      id: 'sn-101',
      kind: 'surname',
      text: '朝霧',
      reading: 'あさぎり',
      culture: 'ja-modern',
      tags: ['自然'],
      note: 'テスト',
      status: 'draft',
    });
    const line2 = JSON.stringify({
      id: 'sn-102',
      kind: 'surname',
      text: '夕凪',
      reading: 'ゆうなぎ',
      culture: 'ja-modern',
      tags: ['海辺'],
      note: 'テスト2',
      status: 'draft',
    });
    const input = `${line1}\n${line2}\n`;

    const result = promoteNameJsonl(input, new Set(['sn-101']));
    expect(result.promotedIds).toEqual(['sn-101']);
    expect(result.alreadyPublishedIds).toEqual([]);

    const outLines = result.updated.trim().split('\n');
    expect(JSON.parse(outLines[0]).status).toBe('published');
    expect(JSON.parse(outLines[1]).status).toBe('draft');
  });
});
