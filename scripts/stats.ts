import { isAiSource, normalizeEntryId } from '../schema/entry.js';
import { loadAllEntries } from './lib/content-loader.js';

function sortCountMap(map: Map<string, number>, limit?: number): [string, number][] {
  const sorted = [...map.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ja'));
  return limit ? sorted.slice(0, limit) : sorted;
}

async function main() {
  const rootDir = process.cwd();
  const { entries, errors } = await loadAllEntries(rootDir);

  if (errors.length > 0) {
    console.warn(`⚠ スキーマエラーのため読み込みスキップされた記事: ${errors.length} 件`);
  }

  let publishedCount = 0;
  let draftCount = 0;
  const categoryCounts = new Map<string, number>();
  const sourceCounts = new Map<string, number>();
  const tagCounts = new Map<string, number>();
  const existingIds = new Set<string>();
  const existingLemmas = new Set<string>();

  for (const e of entries) {
    const fm = e.frontmatter;
    if (fm.status === 'published') publishedCount++;
    else draftCount++;

    existingIds.add(fm.id);
    existingLemmas.add(normalizeEntryId(fm.lemma));

    categoryCounts.set(fm.category, (categoryCounts.get(fm.category) ?? 0) + 1);

    const srcLabel = !fm.source
      ? '(出典なし)'
      : isAiSource(fm.source)
        ? `AI:${fm.source.generator}/${fm.source.model}`
        : fm.source.repo;
    sourceCounts.set(srcLabel, (sourceCounts.get(srcLabel) ?? 0) + 1);

    for (const tag of fm.tags) {
      tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1);
    }
  }

  // 被リンク・未作成リンク集計（1 記事あたり同一ターゲットは 1 カウント）
  const backlinkCounts = new Map<string, number>();
  const missingLinkCounts = new Map<string, number>();

  for (const e of entries) {
    const uniqueTargets = new Set<string>([
      ...e.references.links.map((l) => l.target),
      ...e.frontmatter.synonyms.map((s) => normalizeEntryId(s)),
      ...e.frontmatter.antonyms.map((a) => normalizeEntryId(a)),
    ]);
    uniqueTargets.delete(e.frontmatter.id);

    for (const target of uniqueTargets) {
      if (existingIds.has(target) || existingLemmas.has(target)) {
        backlinkCounts.set(target, (backlinkCounts.get(target) ?? 0) + 1);
      } else {
        missingLinkCounts.set(target, (missingLinkCounts.get(target) ?? 0) + 1);
      }
    }
  }

  console.log('=== ShinLapedia コンテンツ統計 ===');
  console.log(`記事総数: ${entries.length} 件 (published: ${publishedCount}, draft: ${draftCount})`);

  console.log('\n[カテゴリ別]');
  for (const [cat, count] of sortCountMap(categoryCounts)) {
    console.log(`  - ${cat}: ${count} 件`);
  }

  console.log('\n[出典別]');
  for (const [src, count] of sortCountMap(sourceCounts)) {
    console.log(`  - ${src}: ${count} 件`);
  }

  console.log('\n[タグ上位 15]');
  for (const [tag, count] of sortCountMap(tagCounts, 15)) {
    console.log(`  - #${tag}: ${count} 件`);
  }

  console.log('\n[被リンク上位 10]');
  for (const [target, count] of sortCountMap(backlinkCounts, 10)) {
    console.log(`  - ${target}: ${count} 記事から参照`);
  }

  console.log(`\n[未作成リンク（AI 生成キュー）総数: ${missingLinkCounts.size} 件 / 上位 20]`);
  for (const [target, count] of sortCountMap(missingLinkCounts, 20)) {
    console.log(`  - ${target}: ${count} 記事から参照`);
  }
}

main().catch((err) => {
  console.error('統計集計でエラーが発生しました:', err);
  process.exit(1);
});
