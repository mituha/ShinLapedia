import { getEntrySources, isAiSource, normalizeEntryId } from '../schema/entry.js';
import { NAME_CULTURE_LABELS, NAME_GENDER_LABELS, PLACE_TYPE_LABELS } from '../schema/name.js';
import { loadAllEntries } from './lib/content-loader.js';
import { loadAndValidateNameData } from './lib/name-loader.js';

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

    const entrySources = getEntrySources(fm);
    if (entrySources.length === 0) {
      sourceCounts.set('(出典なし)', (sourceCounts.get('(出典なし)') ?? 0) + 1);
    } else {
      for (const src of entrySources) {
        const srcLabel = isAiSource(src)
          ? `AI:${src.generator}/${src.model}`
          : (src.work ?? src.repo ?? src.url ?? '(出典)');
        sourceCounts.set(srcLabel, (sourceCounts.get(srcLabel) ?? 0) + 1);
      }
    }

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

  // 人名・地名データ統計
  const nameData = await loadAndValidateNameData(rootDir);
  const surnames = nameData.records.filter((r) => r.kind === 'surname');
  const givenNames = nameData.records.filter((r) => r.kind === 'given_name');
  const places = nameData.records.filter((r) => r.kind === 'place');

  const cultureCounts = new Map<string, number>();
  for (const r of nameData.records) {
    const label = NAME_CULTURE_LABELS[r.culture];
    cultureCounts.set(label, (cultureCounts.get(label) ?? 0) + 1);
  }
  const genderCounts = new Map<string, number>();
  for (const g of givenNames) {
    const label = NAME_GENDER_LABELS[g.gender];
    genderCounts.set(label, (genderCounts.get(label) ?? 0) + 1);
  }
  const placeTypeCounts = new Map<string, number>();
  for (const p of places) {
    const label = PLACE_TYPE_LABELS[p.place_type];
    placeTypeCounts.set(label, (placeTypeCounts.get(label) ?? 0) + 1);
  }

  console.log('\n=== 人名・地名データ統計 ===');
  console.log(
    `総数: ${nameData.records.length} 件 (姓 ${surnames.length} / 名 ${givenNames.length} / 地名 ${places.length} / 統制タグ ${nameData.tagsConfig?.tags.length ?? 0} 種)`,
  );
  if (nameData.placeParts) {
    console.log(
      `地名合成パーツ: 語幹 ${nameData.placeParts.stems.length} 種 / 接辞 ${nameData.placeParts.affixes.length} 種`,
    );
  }
  console.log('[文化圏別分布]');
  for (const [label, count] of sortCountMap(cultureCounts)) {
    console.log(`  - ${label}: ${count} 件`);
  }
  console.log('[名の性別分布]');
  for (const [label, count] of sortCountMap(genderCounts)) {
    console.log(`  - ${label}: ${count} 件`);
  }
  console.log('[地名の種別分布]');
  for (const [label, count] of sortCountMap(placeTypeCounts)) {
    console.log(`  - ${label}: ${count} 件`);
  }
}

main().catch((err) => {
  console.error('統計集計でエラーが発生しました:', err);
  process.exit(1);
});
