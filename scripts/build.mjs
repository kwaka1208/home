#!/usr/bin/env node
/**
 * scripts/build.mjs — 公開用の dist/ を作り、壊れていないかを確かめる（npm run build）
 *
 * team-dashboard はブラウザがそのまま読む JavaScript で書いているので、変換（バンドル）はしません。
 * 代わりに、公開する前に次のことを確かめ、1 つでも問題があれば失敗します。
 *   1. すべての JavaScript が文法として正しい（node --check）
 *   2. import しているファイルが、すべて存在する（相対パスのもの）
 *   3. index.html が読み込む CSS・JavaScript・画像が、すべて存在する
 *   4. 言語ファイル（ja / en）の文言のキーがそろっている
 *   5. default-dashboard.json が JSON として読める
 * 問題がなければ public/ を dist/ にそのまま写します（GitHub Pages は public/ をそのまま公開しています）。
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const pub = path.join(root, "public");
const dist = path.join(root, "dist");
const errors = [];

/** public/ の下のファイルを、すべて（相対パスで）返す */
function walk(dir, base = dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(full, base) : [path.relative(base, full)];
  });
}

const files = walk(pub);
const scripts = files.filter((f) => f.endsWith(".js") && !f.startsWith(`vendor${path.sep}`));

// 1. 文法（ES モジュールとして確かめるため、.mjs にして node --check に渡す）
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "team-dashboard-check-"));
for (const file of scripts) {
  const copy = path.join(tmp, "check.mjs");
  fs.copyFileSync(path.join(pub, file), copy);
  const result = spawnSync(process.execPath, ["--check", copy], { encoding: "utf8" });
  if (result.status !== 0) errors.push(`${file}: 文法エラー\n${result.stderr.replaceAll(copy, file)}`);
}
fs.rmSync(tmp, { recursive: true, force: true });

// 2. import の行き先
const importPattern = /(?:^|[\s;])(?:import|export)\s[^"'`]*?from\s*["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)|^\s*import\s*["']([^"']+)["']/gm;
for (const file of scripts) {
  const source = fs.readFileSync(path.join(pub, file), "utf8");
  for (const match of source.matchAll(importPattern)) {
    const spec = match[1] || match[2] || match[3];
    if (!spec || !spec.startsWith(".")) continue; // https:// などの外部のものは確かめない
    const target = path.resolve(path.dirname(path.join(pub, file)), spec);
    if (!fs.existsSync(target)) errors.push(`${file}: import 先がありません → ${spec}`);
  }
}

// 3. index.html が読み込むもの
const html = fs.readFileSync(path.join(pub, "index.html"), "utf8");
for (const match of html.matchAll(/\b(?:href|src)="([^"#?]+)[^"]*"/g)) {
  const ref = match[1];
  if (/^(?:[a-z]+:)?\/\//i.test(ref) || ref.startsWith("data:") || ref.startsWith("mailto:")) continue;
  if (!fs.existsSync(path.join(pub, ref))) errors.push(`index.html: 読み込むファイルがありません → ${ref}`);
}

// 4. 言語ファイルのキー
const load = async (name) => (await import(pathToFileURL(path.join(pub, "js", "locales", `${name}.js`)).href)).default;
const [ja, en] = await Promise.all([load("ja"), load("en")]);
const missing = (a, b) => Object.keys(a).filter((k) => !(k in b));
for (const k of missing(ja, en)) errors.push(`locales/en.js に「${k}」がありません`);
for (const k of missing(en, ja)) errors.push(`locales/ja.js に「${k}」がありません`);

// 5. 初期レイアウト
try {
  JSON.parse(fs.readFileSync(path.join(pub, "default-dashboard.json"), "utf8"));
} catch (err) {
  errors.push(`default-dashboard.json が読めません：${err.message}`);
}

if (errors.length) {
  console.error(`ビルドを中止しました（${errors.length} 件の問題）：\n- ${errors.join("\n- ")}`);
  process.exit(1);
}

fs.rmSync(dist, { recursive: true, force: true });
fs.cpSync(pub, dist, { recursive: true });
console.log(`ビルドしました：${files.length} ファイル（JavaScript ${scripts.length} 件を確認）→ dist/`);
