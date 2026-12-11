import fs from 'node:fs/promises';
import path from 'node:path';
import { normalizeEntryId } from '../schema/entry.js';
import { loadAndValidateCommenters } from './lib/commenter-loader.js';
import { loadAllEntries, loadWikiConfig } from './lib/content-loader.js';
import { checkEntryDuplicates, checkNameDuplicates } from './lib/duplicate-checker.js';
import { loadAndValidateNameData } from './lib/name-loader.js';
import { checkEntryStyle } from './lib/style-checker.js';

async function fileExists(filePath: string): Promise<boolean> {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function main() {
  const rootDir = process.cwd();
  const errors: string[] = [];
  const warnings: string[] = [];

  // 1. content/wiki.yaml の検証
  try {
    const wiki = await loadWikiConfig(rootDir);
    console.log(`✓ content/wiki.yaml OK (${wiki.title})`);
  } catch (err) {
    errors.push(`content/wiki.yaml の検証に失敗しました: ${String(err)}`);
  }

  // 2. content/entries/*.md の読み込みとスキーマ検証
  const { entries, errors: loadErrors } = await loadAllEntries(rootDir);
  for (const e of loadErrors) {
    for (const msg of e.messages) {
      errors.push(`[${e.fileName}] ${msg}`);
    }
  }

  // 3. ID 一致・重複・lemma 重複・NFC チェック
  const idMap = new Map<string, string>();
  const lemmaMap = new Map<string, string>();

  for (const entry of entries) {
    const { id, lemma, reading } = entry.frontmatter;
    const expectedFileName = `${id}.md`;
    const normalizedFileName = entry.fileName.normalize('NFC');

    if (entry.fileName !== normalizedFileName) {
      errors.push(`[${entry.fileName}] ファイル名が Unicode NFC 形式ではありません`);
    }
    if (normalizedFileName !== expectedFileName) {
      errors.push(
        `[${entry.fileName}] frontmatter.id ("${id}") とファイル名 ("${expectedFileName}") が一致しません`,
      );
    }

    if (idMap.has(id)) {
      errors.push(`[${entry.fileName}] id "${id}" が ${idMap.get(id)} と重複しています`);
    } else {
      idMap.set(id, entry.fileName);
    }

    const normLemma = normalizeEntryId(lemma);
    if (lemmaMap.has(normLemma)) {
      errors.push(`[${entry.fileName}] lemma "${lemma}" が ${lemmaMap.get(normLemma)} と重複しています`);
    } else {
      lemmaMap.set(normLemma, entry.fileName);
    }

    if (!reading) {
      warnings.push(`[${entry.fileName}] reading（読み）が未設定です`);
    }

    const styleWarnings = checkEntryStyle(entry.raw, entry.frontmatter.author);
    for (const sw of styleWarnings) {
      warnings.push(`[${entry.fileName}:${sw.line}] ${sw.message} -> ${sw.text}`);
    }
  }

  // 3.5. 記事間の重複・類似チェック（警告）
  warnings.push(...checkEntryDuplicates(entries));

  // 4. 埋め込み画像の実在チェック & 内部リンク集計
  const missingLinkSet = new Set<string>();
  let totalLinks = 0;

  for (const entry of entries) {
    const entryDir = path.dirname(entry.filePath);
    for (const img of entry.references.images) {
      const candidatePaths = [
        path.join(entryDir, img.target),
        path.join(rootDir, 'content', 'images', img.target),
        path.join(rootDir, 'content', 'entries', 'images', img.target),
      ];
      const checks = await Promise.all(candidatePaths.map((p) => fileExists(p)));
      if (!checks.some(Boolean)) {
        errors.push(`[${entry.fileName}] 画像ファイルが見つかりません: ${img.target}`);
      }
    }

    const targets = [
      ...entry.references.links.map((l) => l.target),
      ...entry.frontmatter.synonyms.map((s) => normalizeEntryId(s)),
      ...entry.frontmatter.antonyms.map((a) => normalizeEntryId(a)),
    ];
    for (const target of targets) {
      totalLinks++;
      if (!idMap.has(target) && !lemmaMap.has(target)) {
        missingLinkSet.add(target);
      }
    }
  }

  // 5. 人名・地名データ（data/names/）の検証
  const nameResult = await loadAndValidateNameData(rootDir);
  for (const err of nameResult.errors) {
    errors.push(err);
  }
  warnings.push(...checkNameDuplicates(nameResult.records));
  const surnameCount = nameResult.records.filter((r) => r.kind === 'surname').length;
  const givenCount = nameResult.records.filter((r) => r.kind === 'given_name').length;
  const placeCount = nameResult.records.filter((r) => r.kind === 'place').length;
  const partsSummary = nameResult.placeParts
    ? ` / 地名合成パーツ 語幹 ${nameResult.placeParts.stems.length}・接辞 ${nameResult.placeParts.affixes.length}`
    : '';
  console.log(
    `✓ 名前データ検証対象: ${nameResult.records.length} 件 (姓 ${surnameCount} / 名 ${givenCount} / 地名 ${placeCount} / 統制タグ ${nameResult.tagsConfig?.tags.length ?? 0} 種${partsSummary})`,
  );

  // 5.5. 閲覧者名簿（data/commenters.jsonl）の検証
  const commenterResult = await loadAndValidateCommenters(rootDir, nameResult.records);
  for (const err of commenterResult.errors) {
    errors.push(err);
  }
  if (commenterResult.records.length > 0) {
    console.log(`✓ 閲覧者名簿検証対象: ${commenterResult.records.length} 名`);
  }

  // 6. 結果サマリー出力
  console.log(
    `✓ 記事検証対象: ${entries.length} 件 / 内部リンク延べ ${totalLinks} 件 / 未作成リンク（生成キュー）: ${missingLinkSet.size} 件`,
  );

  if (warnings.length > 0) {
    console.log(`\n⚠ 警告 (${warnings.length} 件):`);
    for (const w of warnings.slice(0, 20)) {
      console.log(`  - ${w}`);
    }
    if (warnings.length > 20) {
      console.log(`  ... 他 ${warnings.length - 20} 件`);
    }
  }

  if (errors.length > 0) {
    console.error(`\n✗ エラー (${errors.length} 件):`);
    for (const err of errors) {
      console.error(`  - ${err}`);
    }
    process.exit(1);
  }

  console.log('\n✅ すべての検証をパスしました。');
}

main().catch((err) => {
  console.error('検証処理で予期しないエラーが発生しました:', err);
  process.exit(1);
});
