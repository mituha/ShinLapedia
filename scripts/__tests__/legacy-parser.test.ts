import { describe, expect, it } from 'vitest';
import { formatEntryMarkdown, parseLegacyMarkdown } from '../lib/legacy-parser.js';

describe('scripts/lib/legacy-parser', () => {
  it('obsidian-shinlapedia 形式の辞典記事から読み・類義語・末尾タグを抽出する', () => {
    const raw = `# アイテム

*アイテム*  【名詞】

## 意味
1. 探索者の活動を助ける物品の総称。

## 類義語
- [[道具]]
- [[消費アイテム]]
- [[|彼津高《かづこう》]]

---
#ダンジョンアイテム #探索 #ポーション
`;
    const parsed = parseLegacyMarkdown(raw, {
      fileName: 'アイテム.md',
      repo: 'Novel-DungeonPedia',
      sourcePath: '00_ダンジョン辞典/アイテム.md',
      updatedAt: '2026-12-09',
    });

    expect(parsed.frontmatter.id).toBe('アイテム');
    expect(parsed.frontmatter.reading).toBe('アイテム');
    expect(parsed.frontmatter.category).toBe('道具・アイテム');
    expect(parsed.frontmatter.synonyms).toEqual(['道具', '消費アイテム', '彼津高']);
    expect(parsed.frontmatter.tags).toEqual(['ダンジョンアイテム', '探索', 'ポーション']);
    expect(parsed.body).not.toContain('#ダンジョンアイテム');

    const serialized = formatEntryMarkdown(parsed.frontmatter, parsed.body);
    expect(serialized).toContain('id: アイテム');
    expect(serialized).toContain('## 意味');
  });

  it('Novel-HelloWorld の既存 frontmatter 付き設定資料から管理タグを除外しカテゴリ推定する', () => {
    const raw = `---
tags:
  - character
  - draft
  - 主人公
  - 魔道具師
---
# アレン・クレスト

> **1行要約**: 転生魔道具技師。
`;
    const parsed = parseLegacyMarkdown(raw, {
      fileName: 'アレン・クレスト.md',
      repo: 'Novel-HelloWorld',
      sourcePath: '00_設定/登場人物/アレン・クレスト.md',
      updatedAt: '2026-12-09',
    });

    expect(parsed.frontmatter.id).toBe('アレン・クレスト');
    expect(parsed.frontmatter.category).toBe('人物');
    expect(parsed.frontmatter.tags).toEqual(['主人公', '魔道具師']);
    expect(parsed.frontmatter.status).toBe('published');
  });

  it('H1 にカクヨム記法ルビを含む記事からクリーンな lemma と id を生成する', () => {
    const raw = `# |王立《おうりつ》エルディア|魔導学園《まどうがくえん》\n\n学園の設定本文。`;
    const parsed = parseLegacyMarkdown(raw, {
      fileName: '王立エルディア魔導学園.md',
      repo: 'Novel-HelloWorld',
      sourcePath: '00_設定/設定/組織・社会/王立エルディア魔導学園.md',
      updatedAt: '2026-12-09',
    });

    expect(parsed.frontmatter.lemma).toBe('王立エルディア魔導学園');
    expect(parsed.frontmatter.id).toBe('王立エルディア魔導学園');
    expect(parsed.frontmatter.category).toBe('組織');
  });
});
