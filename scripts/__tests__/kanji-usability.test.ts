import { describe, expect, it } from 'vitest';
import {
  evaluateKanjiUsability,
  evaluateKanjiUsabilityDetail,
  getKanjiSets,
  getKanjiTableMeta,
} from '../../schema/kanji-usability.js';

describe('schema/kanji-usability', () => {
  it('参照漢字表が公式字数（常用2,136字＋人名用864字＝計3,000字・重複なし）を満たす', () => {
    const meta = getKanjiTableMeta();
    const sets = getKanjiSets();

    expect(meta.joyoCount).toBe(2136);
    expect(meta.jinmeiyoCount).toBe(864);
    expect(meta.totalCount).toBe(3000);
    expect(meta.lastAmended).toBe('2026-06-26');
    expect(meta.sources.length).toBeGreaterThanOrEqual(2);

    expect(sets.joyo.size).toBe(2136);
    expect(sets.jinmeiyo.size).toBe(864);
    expect(sets.joyoVariants.size).toBe(4);

    // 常用漢字と人名用漢字の重複がないこと
    for (const ch of sets.jinmeiyo) {
      expect(sets.joyo.has(ch)).toBe(false);
    }
    // 2017年改正「渾」および 2026-06-26 改正「勒」が含まれていること
    expect(sets.jinmeiyo.has('渾')).toBe(true);
    expect(sets.jinmeiyo.has('勒')).toBe(true);
  });

  it('常用漢字・人名用漢字・かな・長音符・繰り返し符号「々」を使用可と判定する', () => {
    // 常用漢字
    expect(evaluateKanjiUsability('太郎')).toEqual({ usable: true, unusableChars: [] });
    // 人名用漢字（2026年改正「勒」・従来人名用「凛」「蒼」「悠」）
    expect(evaluateKanjiUsability('勒')).toEqual({ usable: true, unusableChars: [] });
    expect(evaluateKanjiUsability('蒼凛')).toEqual({ usable: true, unusableChars: [] });
    // ひらがな・カタカナ・長音符
    expect(evaluateKanjiUsability('さくら')).toEqual({ usable: true, unusableChars: [] });
    expect(evaluateKanjiUsability('アリス')).toEqual({ usable: true, unusableChars: [] });
    expect(evaluateKanjiUsability('ルーナ')).toEqual({ usable: true, unusableChars: [] });
    // 繰り返し符号「々」
    expect(evaluateKanjiUsability('奈々')).toEqual({ usable: true, unusableChars: [] });
    expect(evaluateKanjiUsability('佐々木')).toEqual({ usable: true, unusableChars: [] });
  });

  it('使用不可の漢字を検出し、重複除去かつ出現順で返す', () => {
    // 「齋」「龍」など（「龍」は人名用漢字なので可、「齋」「鏖」「魍」「魑」は不可）
    expect(evaluateKanjiUsability('龍')).toEqual({ usable: true, unusableChars: [] });
    expect(evaluateKanjiUsability('齋藤')).toEqual({ usable: false, unusableChars: ['齋'] });
    expect(evaluateKanjiUsability('魑魅魍魎魑')).toEqual({
      usable: false,
      unusableChars: ['魑', '魍', '魎'], // 魅は常用漢字なので除外、魑の重複除去・出現順維持
    });
  });

  it('記号・英字等の想定外文字は使用不可かつ nonStandardChars として検出する', () => {
    const detail = evaluateKanjiUsabilityDetail('A・アリス!');
    expect(detail.usable).toBe(false);
    expect(detail.unusableChars).toEqual(['A', '・', '!']);
    expect(detail.nonStandardChars).toEqual(['A', '・', '!']);
  });
});
