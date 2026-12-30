import fs from 'node:fs/promises';
import path from 'node:path';
import { validate as validateNovelaidraw } from 'novelaidraw';
import {
  ENTRY_TAG_ALIASES,
  extractPlainReading,
  getEntryAuthor,
  getEntryContributors,
  getPrimaryReading,
  normalizeEntryId,
  validateRubyNotationBaseTexts,
} from '../schema/entry.js';
import { extractNovelaidrawBlocks } from '../schema/novelaidraw-fence.js';
import { normalizeEntryWorlds } from '../schema/world.js';
import { checkReaderCommentsAgainstRoster } from './lib/comment-checker.js';
import { loadAndValidateCommenters } from './lib/commenter-loader.js';
import { loadAllEntries, loadWikiConfig } from './lib/content-loader.js';
import { checkEntryDuplicates, checkNameDuplicates } from './lib/duplicate-checker.js';
import { loadAndValidateNameData } from './lib/name-loader.js';
import { checkEntrySectionOrder } from './lib/section-order-checker.js';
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
  const infos: string[] = [];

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
  const missingWorldFiles: string[] = [];

  for (const entry of entries) {
    const { id, lemma } = entry.frontmatter;
    const primaryReading = getPrimaryReading(entry.frontmatter, entry.body);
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

    // ルビ記法の親文字と題名（lemma）の一致チェック（不一致はエラー）
    for (const msg of validateRubyNotationBaseTexts(entry.frontmatter, entry.body)) {
      errors.push(`[${entry.fileName}] ${msg}`);
    }

    if (!primaryReading) {
      warnings.push(`[${entry.fileName}] ruby / reading（読み）が未設定です`);
    } else {
      // 同一記事内の frontmatter reading / ruby 間で重複する読みがないかチェック（ひらがな・カタカナ正規化比較）
      const rawReadings: string[] = [];
      if (entry.frontmatter.reading) rawReadings.push(entry.frontmatter.reading);
      if (entry.frontmatter.ruby !== undefined) {
        rawReadings.push(
          ...(Array.isArray(entry.frontmatter.ruby)
            ? entry.frontmatter.ruby
            : [entry.frontmatter.ruby]),
        );
      }
      const seenNorm = new Set<string>();
      for (const raw of rawReadings) {
        const plain = extractPlainReading(raw).normalize('NFKC').trim();
        if (!plain) continue;
        const norm = plain
          .toLowerCase()
          .replace(/\s+/g, '')
          .replace(/[\u30a1-\u30f6]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60));
        if (seenNorm.has(norm)) {
          warnings.push(`[${entry.fileName}] 読み "${raw}" が同一記事内で重複しています`);
        } else {
          seenNorm.add(norm);
        }
      }
    }

    // タグ表記ゆれの提案（統制外タグ自体は許容し、既知のゆれのみ警告）
    for (const tag of entry.frontmatter.tags ?? []) {
      const canonical = ENTRY_TAG_ALIASES[tag];
      if (canonical) {
        warnings.push(
          `[${entry.fileName}] タグ「${tag}」は表記ゆれの可能性があります。「${canonical}」への置き換えを検討してください`,
        );
      }
    }

    const entryWorlds = normalizeEntryWorlds(entry.frontmatter.world);
    if (entryWorlds.length === 0) {
      missingWorldFiles.push(entry.fileName);
    } else {
      if (
        entryWorlds.length > 1 &&
        entryWorlds.some((w) => w === 'common' || w === 'unknown')
      ) {
        warnings.push(
          `[${entry.fileName}] world に common / unknown と他の世界観が併記されています（${entryWorlds.join(', ')}）`,
        );
      }
      if (entry.frontmatter.category === '世界観' && entryWorlds.length > 1) {
        warnings.push(
          `[${entry.fileName}] カテゴリ「世界観」の記事は world を単一指定にしてください（現在: ${entryWorlds.join(', ')}）`,
        );
      }
    }

    // 人物記事フォーマット（profile / relations）の整合チェック
    const fm = entry.frontmatter;
    if ((fm.profile || (fm.relations && fm.relations.length > 0)) && fm.category !== '人物') {
      warnings.push(
        `[${entry.fileName}] profile / relations はカテゴリ「人物」の記事向けです（現在: ${fm.category}）`,
      );
    }
    if (fm.relations) {
      const seenTargets = new Set<string>();
      for (const rel of fm.relations) {
        const targetId = normalizeEntryId(rel.target);
        if (targetId === fm.id) {
          errors.push(`[${entry.fileName}] relations[].target に自分自身（${rel.target}）は指定できません`);
        }
        if (seenTargets.has(targetId)) {
          warnings.push(`[${entry.fileName}] relations[].target "${rel.target}" が重複しています`);
        }
        seenTargets.add(targetId);
      }
    }

    for (const ow of checkEntrySectionOrder(entry.raw)) {
      warnings.push(`[${entry.fileName}:${ow.line}] ${ow.message} -> ${ow.text}`);
    }

    const styleWarnings = checkEntryStyle(entry.raw, getEntryAuthor(entry.frontmatter), {
      contributors: getEntryContributors(entry.frontmatter),
    });
    for (const sw of styleWarnings) {
      warnings.push(`[${entry.fileName}:${sw.line}] ${sw.message} -> ${sw.text}`);
    }

    // 記事本文中の novelaidraw 対象コードブロックの構文検証（描画経路と同一パーサーを使用）
    const ndBlocks = extractNovelaidrawBlocks(entry.body);
    for (const block of ndBlocks) {
      const ndDiags = validateNovelaidraw(
        block.code,
        block.overrideType ? { type: block.overrideType } : undefined,
      );
      for (const d of ndDiags) {
        const absLine = block.contentStartLine + d.line - 1;
        errors.push(`[${entry.fileName}:${absLine}] novelaidraw: ${d.message}`);
      }
    }
  }

  // 3.5. 記事間の重複・類似チェック（警告）
  warnings.push(...checkEntryDuplicates(entries));

  // 3.6. world 未指定チェック（移行期間中の警告爆発を抑えるため 5 件超はサマリー 1 件へ集約）
  if (missingWorldFiles.length > 0) {
    if (missingWorldFiles.length <= 5) {
      for (const fn of missingWorldFiles) {
        warnings.push(`[${fn}] world（世界観）が未設定です`);
      }
    } else {
      const sample = missingWorldFiles.slice(0, 3).join(', ');
      warnings.push(
        `world（世界観）が未設定の記事が ${missingWorldFiles.length} 件あります（移行期間中・例: ${sample} ほか）`,
      );
    }
  }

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
      ...(entry.frontmatter.relations ?? []).map((r) => normalizeEntryId(r.target)),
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
  warnings.push(...nameResult.warnings);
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
  const ku = nameResult.kanjiUsability;
  console.log(
    `✓ 戸籍名漢字判定: 使用可 ${ku.usable} 件 / 使用不可の字を含む ${ku.unusable} 件 (姓 不可 ${ku.byKind.surname.unusable} / 名 不可 ${ku.byKind.given_name.unusable} / 地名 不可 ${ku.byKind.place.unusable})`,
  );

  // 5.5. 閲覧者名簿（data/commenters.jsonl）の検証
  const commenterResult = await loadAndValidateCommenters(rootDir, nameResult.records);
  for (const err of commenterResult.errors) {
    errors.push(err);
  }
  if (commenterResult.records.length > 0) {
    console.log(`✓ 閲覧者名簿検証対象: ${commenterResult.records.length} 名`);
  }

  // 5.6. 閲覧者コメント署名と名簿・世界観の照合
  const commentCheck = checkReaderCommentsAgainstRoster(entries, commenterResult.records);
  if (commentCheck.unregisteredSigners.length > 0) {
    if (commentCheck.unregisteredSigners.length <= 5) {
      for (const issue of commentCheck.unregisteredSigners) {
        warnings.push(
          `[${issue.fileName}] 閲覧者コメントの署名 "${issue.signer}" が data/commenters.jsonl に登録されていません`,
        );
      }
    } else {
      const sample = commentCheck.unregisteredSigners
        .slice(0, 3)
        .map((i) => `${i.fileName}「${i.signer}」`)
        .join(', ');
      warnings.push(
        `閲覧者名簿に未登録のコメント署名が ${commentCheck.unregisteredSigners.length} 件あります（既存記事移行中・例: ${sample} ほか）`,
      );
    }
  }
  for (const cw of commentCheck.crossWorldComments) {
    infos.push(
      `[${cw.fileName}] 他世界観からのコメント: ${cw.commenterName} (${cw.commenterWorld}) → 記事 (${cw.entryWorlds.join(', ')})`,
    );
  }

  // 6. 結果サマリー出力
  console.log(
    `✓ 記事検証対象: ${entries.length} 件 / 内部リンク延べ ${totalLinks} 件 / 未作成リンク（生成キュー）: ${missingLinkSet.size} 件`,
  );

  if (infos.length > 0) {
    console.log(`\nℹ 情報 (${infos.length} 件):`);
    for (const info of infos.slice(0, 10)) {
      console.log(`  - ${info}`);
    }
    if (infos.length > 10) {
      console.log(`  ... 他 ${infos.length - 10} 件`);
    }
  }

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
