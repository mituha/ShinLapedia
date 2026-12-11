import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  parsePorcelainOutput,
  submitBatchCommit,
  validateSubmitPaths,
} from '../lib/submit.js';

describe('scripts/lib/submit', () => {
  it('許可ディレクトリ外のパスを拒否し、日本語ファイル名を正常に許可する', () => {
    const ok = validateSubmitPaths([
      'content/entries/ステータス.md',
      'data\\names\\surnames.jsonl',
      './reports/2026-12-12_add-entries.md',
    ]);
    expect(ok.invalid).toEqual([]);
    expect(ok.normalized).toEqual([
      'content/entries/ステータス.md',
      'data/names/surnames.jsonl',
      'reports/2026-12-12_add-entries.md',
    ]);

    const ng = validateSubmitPaths([
      'content/entries/ステータス.md',
      'site/src/pages/index.astro',
      '.github/workflows/ci.yml',
    ]);
    expect(ng.invalid).toEqual(['site/src/pages/index.astro', '.github/workflows/ci.yml']);
  });

  it('git status --porcelain 出力から日本語ファイル名やリネームを抽出できる', () => {
    const sample = [
      '?? content/entries/エッグ.md',
      ' M data/names/surnames.jsonl',
      'R  reports/old.md -> reports/2026-12-12_add-entries.md',
    ].join('\n');
    expect(parsePorcelainOutput(sample)).toEqual([
      'content/entries/エッグ.md',
      'data/names/surnames.jsonl',
      'reports/2026-12-12_add-entries.md',
    ]);
  });

  it('dry-run は API を呼ばずプランを返し、許可外パスではエラー終了する', async () => {
    const dry = await submitBatchCommit({
      repoRoot: process.cwd(),
      repo: 'mituha/ShinLapedia',
      baseBranch: 'main',
      branch: 'ai/add-entries-2026-12-12',
      message: 'AI Task (add-entries): 2026-12-12',
      files: ['content/entries/ステータス.md', 'reports/2026-12-12_add-entries.md'],
      createPr: true,
      autoMerge: true,
      dryRun: true,
    });
    expect(dry.dryRun).toBe(true);
    expect(dry.plan.files).toHaveLength(2);

    await expect(
      submitBatchCommit({
        repoRoot: process.cwd(),
        repo: 'mituha/ShinLapedia',
        baseBranch: 'main',
        branch: 'ai/add-entries-2026-12-12',
        message: 'bad path test',
        files: ['site/package.json'],
        createPr: false,
        autoMerge: false,
        dryRun: true,
      }),
    ).rejects.toThrow('許可ディレクトリ');
  });

  it('Git Data API で複数日本語ファイルを 1 コミット＋PR＋auto-merge で送信し、既存ブランチは拒否する', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'shinlapedia-submit-'));
    try {
      await fs.mkdir(path.join(tmpDir, 'content', 'entries'), { recursive: true });
      await fs.mkdir(path.join(tmpDir, 'reports'), { recursive: true });
      await fs.writeFile(path.join(tmpDir, 'content', 'entries', 'テスト記事.md'), '# テスト\n', 'utf8');
      await fs.writeFile(path.join(tmpDir, 'reports', '2026-12-12_add-entries.md'), '# レポート\n', 'utf8');

      const calls: Array<{ url: string; method: string; body?: unknown }> = [];
      const mockFetch: typeof fetch = async (input, init) => {
        const url = String(input);
        const method = init?.method ?? 'GET';
        const body = init?.body ? JSON.parse(String(init.body)) : undefined;
        calls.push({ url, method, body });

        if (method === 'GET' && url.includes('/git/ref/heads/ai/')) {
          return new Response('', { status: 404 });
        }
        if (method === 'GET' && url.endsWith('/git/ref/heads/main')) {
          return new Response(JSON.stringify({ object: { sha: 'base-commit-sha' } }), { status: 200 });
        }
        if (method === 'GET' && url.endsWith('/git/commits/base-commit-sha')) {
          return new Response(JSON.stringify({ tree: { sha: 'base-tree-sha' } }), { status: 200 });
        }
        if (method === 'POST' && url.endsWith('/git/blobs')) {
          return new Response(JSON.stringify({ sha: `blob-${calls.length}` }), { status: 201 });
        }
        if (method === 'POST' && url.endsWith('/git/trees')) {
          return new Response(JSON.stringify({ sha: 'new-tree-sha' }), { status: 201 });
        }
        if (method === 'POST' && url.endsWith('/git/commits')) {
          return new Response(JSON.stringify({ sha: 'new-commit-sha' }), { status: 201 });
        }
        if (method === 'POST' && url.endsWith('/git/refs')) {
          return new Response(JSON.stringify({ ref: 'refs/heads/ai/add-entries-2026-12-12' }), { status: 201 });
        }
        if (method === 'POST' && url.endsWith('/pulls')) {
          return new Response(
            JSON.stringify({
              html_url: 'https://github.com/mituha/ShinLapedia/pull/99',
              number: 99,
              node_id: 'PR_kwDO_test',
            }),
            { status: 201 },
          );
        }
        if (method === 'POST' && url === 'https://api.github.com/graphql') {
          return new Response(JSON.stringify({ data: { enablePullRequestAutoMerge: { pullRequest: { number: 99 } } } }), { status: 200 });
        }
        return new Response('unexpected', { status: 500 });
      };

      const res = await submitBatchCommit({
        repoRoot: tmpDir,
        repo: 'mituha/ShinLapedia',
        baseBranch: 'main',
        branch: 'ai/add-entries-2026-12-12',
        message: 'AI Task (add-entries): 2026-12-12',
        files: ['content/entries/テスト記事.md', 'reports/2026-12-12_add-entries.md'],
        createPr: true,
        autoMerge: true,
        dryRun: false,
        token: 'dummy-secret-token',
        fetchImpl: mockFetch,
      });

      expect(res.commitSha).toBe('new-commit-sha');
      expect(res.prNumber).toBe(99);
      expect(res.autoMergeEnabled).toBe(true);

      // tree 作成時に日本語パスが UTF-8 のまま渡されていること
      const treeCall = calls.find((c) => c.url.endsWith('/git/trees'));
      expect(treeCall?.body).toMatchObject({
        base_tree: 'base-tree-sha',
        tree: [
          { path: 'content/entries/テスト記事.md', mode: '100644', type: 'blob' },
          { path: 'reports/2026-12-12_add-entries.md', mode: '100644', type: 'blob' },
        ],
      });

      // 既存ブランチがある場合は上書きせずエラーになること
      const existingFetch: typeof fetch = async () => new Response(JSON.stringify({ ref: 'exists' }), { status: 200 });
      await expect(
        submitBatchCommit({
          repoRoot: tmpDir,
          repo: 'mituha/ShinLapedia',
          baseBranch: 'main',
          branch: 'ai/add-entries-2026-12-12',
          message: 'duplicate branch',
          files: ['content/entries/テスト記事.md'],
          createPr: false,
          autoMerge: false,
          dryRun: false,
          token: 'dummy-secret-token',
          fetchImpl: existingFetch,
        }),
      ).rejects.toThrow('既にリモートに存在します');
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });
});
