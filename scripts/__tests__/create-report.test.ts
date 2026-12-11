import { describe, expect, it } from 'vitest';
import {
  buildReportMarkdown,
  parseNameDiffNumstat,
  resolveReportFileName,
} from '../lib/report-generator.js';

describe('scripts/lib/report-generator', () => {
  it('既存ファイルがある場合は -2, -3 の連番ファイル名を採番する', () => {
    const existing = new Set(['2026-12-12_add-entries.md', '2026-12-12_add-entries-2.md']);
    expect(resolveReportFileName(existing, '2026-12-12', 'add-entries')).toBe(
      '2026-12-12_add-entries-3.md',
    );
    expect(resolveReportFileName(existing, '2026-12-12', 'add-names')).toBe(
      '2026-12-12_add-names.md',
    );
  });

  it('git diff --numstat 出力から名前データの追加・削除行数を集計できる', () => {
    const out = [
      '3\t0\tdata/names/surnames.jsonl',
      '2\t1\tdata/names/places.jsonl',
      '10\t0\tcontent/entries/テスト.md',
    ].join('\n');
    expect(parseNameDiffNumstat(out)).toEqual([
      { file: 'data/names/surnames.jsonl', addedLines: 3, removedLines: 0 },
      { file: 'data/names/places.jsonl', addedLines: 2, removedLines: 1 },
    ]);
  });

  it('変更ファイル・差分件数・検証欄・選定理由欄を含む雛形 Markdown を生成できる', () => {
    const md = buildReportMarkdown({
      task: 'add-entries',
      dateStr: '2026-12-12',
      executor: 'muse',
      model: 'gemini-2.5-pro',
      changes: {
        entryFiles: ['content/entries/魔石.md'],
        nameDiffs: [{ file: 'data/names/surnames.jsonl', addedLines: 2, removedLines: 0 }],
        otherFiles: [],
      },
    });

    expect(md).toContain('# AI タスク実行レポート: `add-entries`（2026-12-12）');
    expect(md).toContain('[魔石.md](../content/entries/魔石.md)');
    expect(md).toContain('[surnames.jsonl](../data/names/surnames.jsonl)');
    expect(md).toContain('npm run validate');
    expect(md).toContain('npm test');
    expect(md).toContain('npm --prefix site run build');
    expect(md).toContain('選定理由');
  });
});
