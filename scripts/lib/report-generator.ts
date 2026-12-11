import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { parsePorcelainOutput } from './submit.js';

export interface ReportChangeSummary {
  entryFiles: string[];
  nameDiffs: Array<{ file: string; addedLines: number; removedLines: number }>;
  otherFiles: string[];
}

export interface BuildReportOptions {
  task: string;
  dateStr: string;
  executor: string;
  model: string;
  changes: ReportChangeSummary;
}

/**
 * 既存レポートと衝突しない出力ファイル名を決定する（YYYY-MM-DD_<task>.md, -2.md, -3.md...）
 */
export function resolveReportFileName(
  existingFileNames: ReadonlySet<string>,
  dateStr: string,
  task: string,
): string {
  const safeTask = task.trim().replace(/[^a-zA-Z0-9_-]/g, '-');
  const base = `${dateStr}_${safeTask}`;
  if (!existingFileNames.has(`${base}.md`)) {
    return `${base}.md`;
  }
  let seq = 2;
  while (existingFileNames.has(`${base}-${seq}.md`)) {
    seq += 1;
  }
  return `${base}-${seq}.md`;
}

/**
 * git diff --numstat の出力から特定ファイルの追加・削除行数を集計する
 */
export function parseNameDiffNumstat(
  numstatOutput: string,
): Array<{ file: string; addedLines: number; removedLines: number }> {
  const list: Array<{ file: string; addedLines: number; removedLines: number }> = [];
  for (const line of numstatOutput.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const parts = line.split('\t');
    if (parts.length < 3) continue;
    const added = Number.parseInt(parts[0] ?? '0', 10) || 0;
    const removed = Number.parseInt(parts[1] ?? '0', 10) || 0;
    const file = (parts[2] ?? '').trim().replace(/\\/g, '/');
    if (file.startsWith('data/names/')) {
      list.push({ file, addedLines: added, removedLines: removed });
    }
  }
  return list;
}

/**
 * ローカルリポジトリの git 変更差分（記事・名前データ）を収集する
 */
export function collectReportChangesFromGit(repoRoot: string): ReportChangeSummary {
  const statusOut = execFileSync(
    'git',
    ['-c', 'core.quotepath=false', 'status', '--porcelain', '-uall'],
    { cwd: repoRoot, encoding: 'utf8' },
  );
  const changedFiles = parsePorcelainOutput(statusOut);

  const entryFiles = changedFiles.filter((f) => f.startsWith('content/entries/'));
  const nameFiles = changedFiles.filter((f) => f.startsWith('data/names/'));
  const otherFiles = changedFiles.filter(
    (f) => !f.startsWith('content/entries/') && !f.startsWith('data/names/') && !f.startsWith('reports/'),
  );

  let nameDiffs: ReportChangeSummary['nameDiffs'] = [];
  if (nameFiles.length > 0) {
    try {
      const numstat = execFileSync(
        'git',
        ['-c', 'core.quotepath=false', 'diff', '--numstat', 'HEAD', '--', 'data/names/'],
        { cwd: repoRoot, encoding: 'utf8' },
      );
      nameDiffs = parseNameDiffNumstat(numstat);
    } catch {
      nameDiffs = nameFiles.map((file) => ({ file, addedLines: 0, removedLines: 0 }));
    }
    // Untracked の名前データファイルも補完
    const seen = new Set(nameDiffs.map((d) => d.file));
    for (const nf of nameFiles) {
      if (!seen.has(nf)) {
        const abs = path.join(repoRoot, nf);
        const lines = fs.existsSync(abs)
          ? fs.readFileSync(abs, 'utf8').split(/\r?\n/).filter((l) => l.trim()).length
          : 0;
        nameDiffs.push({ file: nf, addedLines: lines, removedLines: 0 });
      }
    }
  }

  return { entryFiles, nameDiffs, otherFiles };
}

/**
 * reports/TEMPLATE.md 準拠の実行レポート雛形 Markdown を生成する
 */
export function buildReportMarkdown(options: BuildReportOptions): string {
  const { task, dateStr, executor, model, changes } = options;
  const totalNameAdded = changes.nameDiffs.reduce((sum, d) => sum + d.addedLines, 0);
  const totalCount = changes.entryFiles.length + totalNameAdded;

  const taskDocLink = ['add-entries', 'add-names', 'maintain-names', 'add-comments'].includes(task)
    ? `[tasks/${task}.md](../tasks/${task}.md)`
    : `[tasks/README.md](../tasks/README.md)`;

  const rows: string[] = [];
  for (const f of changes.entryFiles) {
    const base = path.posix.basename(f);
    const kind = task === 'add-comments' ? '閲覧者コメント追記' : '記事追加/更新';
    rows.push(`| [${base}](../${f}) | ${kind} | \`published\` | （選定理由を記載） |`);
  }
  for (const nd of changes.nameDiffs) {
    const base = path.posix.basename(nd.file);
    rows.push(
      `| [${base}](../${nd.file}) | 名前データ (+${nd.addedLines} / -${nd.removedLines}) | \`published\` | （追加・保守内容を記載） |`,
    );
  }
  for (const ofile of changes.otherFiles) {
    if (ofile === 'data/commenters.jsonl') {
      rows.push(`| [commenters.jsonl](../${ofile}) | 閲覧者名簿更新 | \`published\` | （追加・更新した閲覧者を記載） |`);
    }
  }
  if (rows.length === 0) {
    rows.push('| （変更対象ファイルを記載） | — | — | （選定理由を記載） |');
  }

  return `# AI タスク実行レポート: \`${task}\`（${dateStr}）

- **実行日**: ${dateStr}
- **対象タスク**: ${taskDocLink}
- **実行者**: \`${executor}\`
- **使用モデル**: \`${model}\`
- **変更件数**: ${totalCount} 件（記事 ${changes.entryFiles.length} 件 / 名前データ追加 ${totalNameAdded} 行）

---

## 1. 実施概要・選定理由

（今回どの候補・方針でデータを作成・保守したかを 2〜4 行で記載）

---

## 2. 追加・変更ファイル一覧

| ファイル / ID | 種別 | ステータス | 概要・選定理由 |
| :--- | :--- | :---: | :--- |
${rows.join('\n')}

---

## 3. 検証結果

| チェック項目 | コマンド | 結果 | 備考 |
| :--- | :--- | :---: | :--- |
| スキーマ・整合性検証 | \`npm run validate\` | （PASS / FAIL） | （件数・警告数など） |
| 単体テスト | \`npm test\` | （PASS / FAIL） | （テスト件数） |
| サイトビルド | \`npm --prefix site run build\` | （PASS / FAIL） | （ページ数など） |

---

## 4. 確認ポイント・未解決事項

- （世界観との整合確認、保留した \`draft\` 項目や今後の課題があれば記載）
`;
}
