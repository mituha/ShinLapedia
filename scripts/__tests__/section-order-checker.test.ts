import { describe, expect, it } from 'vitest';
import { checkEntrySectionOrder } from '../lib/section-order-checker.js';

function md(...headings: string[]): string {
  return ['---', 'id: テスト', '---', '', '# テスト', '', ...headings.flatMap((h) => [`## ${h}`, '本文。', ''])].join('\n');
}

describe('scripts/lib/section-order-checker', () => {
  it('標準順序の記事は警告しない', () => {
    const warnings = checkEntrySectionOrder(
      md('概要', '説明', '性格', '例文', 'フレーバーテキスト', '関連項目', '閲覧者コメント', 'げんじゃメモ'),
    );
    expect(warnings).toHaveLength(0);
  });

  it('閲覧者コメントが関連項目・フレーバーテキストより前にあると警告する', () => {
    const warnings = checkEntrySectionOrder(md('概要', '意味', '解説', '閲覧者コメント', 'フレーバーテキスト', '関連項目'));
    expect(warnings).toHaveLength(2);
    expect(warnings[0]?.message).toContain('フレーバーテキスト');
    expect(warnings[1]?.message).toContain('関連項目');
  });

  it('セリフ・口癖の後に各論の節があると警告する', () => {
    const warnings = checkEntrySectionOrder(md('概要', '能力・特技', 'セリフ・口癖', '趣味・好物', '関連項目'));
    expect(warnings).toHaveLength(1);
    expect(warnings[0]?.message).toContain('趣味・好物');
  });

  it('未知の見出しは各論として扱い警告対象にしない', () => {
    const warnings = checkEntrySectionOrder(md('概要', '説明', '例文', '異世界での扱い', '関連項目', '修正内容'));
    expect(warnings).toHaveLength(0);
  });

  it('鑑定結果は説明と同格で概要の直後に置いてよい', () => {
    const warnings = checkEntrySectionOrder(md('概要', '鑑定結果', '説明', '登場', '例文', '関連項目', 'げんじゃメモ'));
    expect(warnings).toHaveLength(0);
  });

  it('意味（世界観名）節は意味と同格として扱う', () => {
    const warnings = checkEntrySectionOrder(md('概要', '意味（ダンジョン辞典）', '意味（ダンマスゲーム）', '例文', '関連項目'));
    expect(warnings).toHaveLength(0);
  });

  it('コードブロック内の見出し風行は無視する', () => {
    const text = ['## 概要', '本文。', '', '```', '## げんじゃメモ', '```', '', '## 関連項目', '- [[x]]'].join('\n');
    expect(checkEntrySectionOrder(text)).toHaveLength(0);
  });

  it('統一後の節名（解説・解説（世界観名）・語源・登場・メモ）が警告なしで通る（Issue #426）', () => {
    const warnings = checkEntrySectionOrder(
      md('概要', '解説', '解説（ダンジョン辞典）', '語源', '登場', '例文', 'フレーバーテキスト', '関連項目', '閲覧者コメント', 'メモ'),
    );
    expect(warnings).toHaveLength(0);
  });
});
