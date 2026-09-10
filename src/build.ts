/**
 * Adaptive Card ビルド・検証スクリプト（複数エージェント対応版）
 *
 * cards/<エージェント>/*.json（テンプレート）を検証し、以下を生成する。
 *   dist/paste/<エージェント>/    … Copilot Studio へ貼り付ける整形済み JSON
 *   dist/preview/<エージェント>/  … サンプルデータ（*.data.json）を展開した JSON
 *   dist/report.md                … 検証結果レポート
 *
 * 検証内容・閾値は保守点検アシスタント版と同一:
 *   - version 1.5 以下（Teams チャネル上限）
 *   - Input id 重複なし / Input があれば Action.Submit 必須
 *   - ミニファイ後サイズ 警告 25KB / 上限 28KB（実勢値）
 *   - Base64 画像 data URI 警告 20,000 文字 / 上限 25,000 文字
 *
 * 使い方:
 *   npm run build   … ビルド + 検証
 *   npm run check   … --strict（警告もエラー扱い）
 */
import * as fs from "node:fs";
import * as path from "node:path";
import * as ACData from "adaptivecards-templating";

const STRICT = process.argv.includes("--strict");

const ROOT = path.resolve(import.meta.dirname, "..");
const CARDS_DIR = path.join(ROOT, "cards");
const DIST = path.join(ROOT, "dist");

const CARD_SIZE_LIMIT = 28 * 1024;
const CARD_SIZE_WARN = 25 * 1024;
const IMAGE_B64_LIMIT = 25_000;
const IMAGE_B64_WARN = 20_000;
const MAX_AC_VERSION = 1.5;

type Level = "OK" | "WARN" | "ERROR";
interface CheckResult {
  file: string;
  level: Level;
  message: string;
}

const results: CheckResult[] = [];
const add = (file: string, level: Level, message: string) =>
  results.push({ file, level, message });

function walk(node: unknown, visit: (obj: Record<string, unknown>) => void): void {
  if (Array.isArray(node)) {
    for (const item of node) walk(item, visit);
  } else if (node !== null && typeof node === "object") {
    visit(node as Record<string, unknown>);
    for (const value of Object.values(node)) walk(value, visit);
  }
}

function validateCard(file: string, card: Record<string, unknown>, minified: string): void {
  if (card.type !== "AdaptiveCard") add(file, "ERROR", `type が AdaptiveCard ではない: ${card.type}`);
  const version = Number(card.version);
  if (!Number.isFinite(version)) {
    add(file, "ERROR", `version が不正: ${card.version}`);
  } else if (version > MAX_AC_VERSION) {
    add(file, "ERROR", `version ${card.version} は上限 ${MAX_AC_VERSION}（Teams チャネル）を超過`);
  }

  const inputIds: string[] = [];
  let hasInput = false;
  let hasSubmit = false;
  walk(card, (obj) => {
    const t = typeof obj.type === "string" ? obj.type : "";
    if (t.startsWith("Input.")) {
      hasInput = true;
      if (typeof obj.id === "string") inputIds.push(obj.id);
    }
    if (t === "Action.Submit") hasSubmit = true;
    if (typeof obj.url === "string" && obj.url.startsWith("data:image")) {
      const len = obj.url.length;
      if (len > IMAGE_B64_LIMIT) {
        add(file, "ERROR", `Base64 画像が ${len.toLocaleString()} 文字（上限 ${IMAGE_B64_LIMIT.toLocaleString()}）。npm run img で再圧縮すること`);
      } else if (len > IMAGE_B64_WARN) {
        add(file, "WARN", `Base64 画像が ${len.toLocaleString()} 文字（警告閾値 ${IMAGE_B64_WARN.toLocaleString()}）`);
      }
    }
  });
  const dup = inputIds.filter((id, i) => inputIds.indexOf(id) !== i);
  if (dup.length > 0) add(file, "ERROR", `Input id が重複: ${[...new Set(dup)].join(", ")}`);
  if (hasInput && !hasSubmit) add(file, "ERROR", "Input 要素があるのに Action.Submit が無い（値を送信できない）");

  const size = Buffer.byteLength(minified, "utf8");
  if (size > CARD_SIZE_LIMIT) {
    add(file, "ERROR", `ミニファイ後 ${(size / 1024).toFixed(1)}KB（上限 ${CARD_SIZE_LIMIT / 1024}KB）`);
  } else if (size > CARD_SIZE_WARN) {
    add(file, "WARN", `ミニファイ後 ${(size / 1024).toFixed(1)}KB（警告閾値 ${CARD_SIZE_WARN / 1024}KB）`);
  } else {
    add(file, "OK", `ミニファイ後 ${(size / 1024).toFixed(1)}KB`);
  }
}

function processDir(agentDir: string): number {
  const srcDir = agentDir ? path.join(CARDS_DIR, agentDir) : CARDS_DIR;
  const pasteDir = path.join(DIST, "paste", agentDir);
  const previewDir = path.join(DIST, "preview", agentDir);
  fs.mkdirSync(pasteDir, { recursive: true });
  fs.mkdirSync(previewDir, { recursive: true });

  const files = fs
    .readdirSync(srcDir)
    .filter((f) => f.endsWith(".json") && !f.endsWith(".data.json"))
    .sort();

  for (const file of files) {
    const label = agentDir ? `${agentDir}/${file}` : file;
    const raw = fs.readFileSync(path.join(srcDir, file), "utf8");
    let card: Record<string, unknown>;
    try {
      card = JSON.parse(raw);
    } catch (e) {
      add(label, "ERROR", `JSON パース失敗: ${(e as Error).message}`);
      continue;
    }

    const minified = JSON.stringify(card);
    validateCard(label, card, minified);
    fs.writeFileSync(path.join(pasteDir, file), JSON.stringify(card, null, 2), "utf8");

    const dataFile = path.join(srcDir, file.replace(/\.json$/, ".data.json"));
    if (fs.existsSync(dataFile)) {
      try {
        const data = JSON.parse(fs.readFileSync(dataFile, "utf8"));
        const template = new ACData.Template(card);
        const expanded = template.expand({ $root: data });
        fs.writeFileSync(
          path.join(previewDir, file.replace(/\.json$/, ".expanded.json")),
          JSON.stringify(expanded, null, 2),
          "utf8"
        );
        const size = Buffer.byteLength(JSON.stringify(expanded), "utf8");
        if (size > CARD_SIZE_LIMIT) {
          add(label, "ERROR", `データ展開後 ${(size / 1024).toFixed(1)}KB（上限超過）`);
        }
      } catch (e) {
        add(label, "ERROR", `テンプレート展開失敗: ${(e as Error).message}`);
      }
    }
  }
  return files.length;
}

function main(): void {
  // cards/ 直下のサブフォルダ（エージェント別）と直下の JSON の両方を処理する
  const entries = fs.readdirSync(CARDS_DIR, { withFileTypes: true });
  let total = 0;
  for (const e of entries.filter((e) => e.isDirectory()).sort((a, b) => a.name.localeCompare(b.name))) {
    total += processDir(e.name);
  }
  if (entries.some((e) => e.isFile() && e.name.endsWith(".json"))) {
    total += processDir("");
  }
  if (total === 0) {
    console.error(`カードが見つかりません: ${CARDS_DIR}`);
    process.exit(1);
  }

  const lines: string[] = [
    "# Adaptive Card 検証レポート",
    "",
    "| カード | 判定 | 内容 |",
    "|---|---|---|",
    ...results.map((r) => `| ${r.file} | ${r.level} | ${r.message} |`),
    "",
  ];
  fs.writeFileSync(path.join(DIST, "report.md"), lines.join("\n"), "utf8");

  const errors = results.filter((r) => r.level === "ERROR");
  const warns = results.filter((r) => r.level === "WARN");
  for (const r of results) console.log(`[${r.level}] ${r.file}: ${r.message}`);
  console.log(`\n完了: エラー ${errors.length} 件 / 警告 ${warns.length} 件 / カード ${total} 枚`);
  console.log(`貼付用: ${path.join(DIST, "paste")}`);
  console.log(`プレビュー用: ${path.join(DIST, "preview")}`);

  if (errors.length > 0 || (STRICT && warns.length > 0)) process.exit(1);
}

main();
