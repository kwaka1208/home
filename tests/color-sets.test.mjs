// カラーセットが WCAG 2.2 AA のコントラストを満たすかのテスト
// tokens.css（標準：デジタルブルー）と themes.css（ほかのセット）の色を読み、
// ライト・ダークの両方で、文字と背景・ボタンの文字とアクセント色・部品の境界を確かめる。
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { COLOR_SETS } from "../public/js/config.js";

const css = async (name) => readFile(new URL(`../public/css/${name}`, import.meta.url), "utf8");

/** ブロックの中の --name: 値; を { name: [ライト, ダーク] } にする */
function readVars(block) {
  const vars = {};
  for (const m of block.matchAll(/--([a-z0-9-]+):\s*([^;]+);/g)) {
    const value = m[2].trim();
    const ld = value.match(/^light-dark\(\s*(#[0-9a-f]{6})\s*,\s*(#[0-9a-f]{6})\s*\)$/i);
    if (ld) vars[m[1].replace(/^color-/, "")] = [ld[1], ld[2]];
    else if (/^#[0-9a-f]{6}$/i.test(value)) vars[m[1].replace(/^color-/, "")] = [value, value];
  }
  return vars;
}

function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a, b) {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

async function colorSets() {
  const tokens = await css("tokens.css");
  const themes = await css("themes.css");
  const root = readVars(tokens.slice(tokens.indexOf("[data-preset] {"), tokens.indexOf("/* ---------- 文字")));
  const sets = { "": root };
  for (const m of themes.matchAll(/\[data-preset="([a-z]+)"\]\s*\{([^}]*)\}/g)) {
    sets[m[1]] = { ...root, ...(sets[m[1]] || {}), ...readVars(m[2]) };
  }
  return sets;
}

/** [前景, 背景, 必要な比, 何か] */
const PAIRS = [
  ["text", "surface", 4.5, "本文"],
  ["text", "bg", 4.5, "本文（ページの背景）"],
  ["text-muted", "surface", 4.5, "補足の文字"],
  ["text-muted", "surface-muted", 4.5, "補足の文字（薄い背景）"],
  ["accent", "surface", 4.5, "リンク・アクセントの文字"],
  ["accent", "bg", 4.5, "リンク（ページの背景）"],
  ["accent", "accent-soft", 4.5, "選択中の文字"],
  ["accent-contrast", "accent", 4.5, "ボタンの文字"],
  ["accent-contrast", "accent-hover", 4.5, "ボタンの文字（マウスを乗せたとき）"],
  ["danger", "surface", 4.5, "エラーの文字"],
  ["success", "surface", 4.5, "成功の文字"],
  ["warning", "surface", 4.5, "注意の文字"],
  ["border-strong", "surface", 3, "入力欄の境界"],
];

test("config.js のカラーセットと themes.css のセットが対応している", async () => {
  const sets = await colorSets();
  assert.deepEqual(COLOR_SETS.map((c) => c.id).sort(), Object.keys(sets).sort());
  assert.ok(COLOR_SETS.length >= 4);
});

test("どのカラーセットも、ライト・ダークの両方で WCAG AA を満たす", async () => {
  const sets = await colorSets();
  const failures = [];
  for (const [id, vars] of Object.entries(sets)) {
    for (const mode of [0, 1]) {
      for (const [fg, bg, need, what] of PAIRS) {
        assert.ok(vars[fg] && vars[bg], `${id || "default"}: --color-${fg} / --color-${bg} が読めません`);
        const ratio = contrast(vars[fg][mode], vars[bg][mode]);
        if (ratio < need) {
          failures.push(`${id || "default"}（${mode ? "ダーク" : "ライト"}）${what}: ${vars[fg][mode]} / ${vars[bg][mode]} = ${ratio.toFixed(2)} < ${need}`);
        }
      }
    }
  }
  assert.deepEqual(failures, []);
});

test("コントラスト比の計算（白と黒は 21:1）", () => {
  assert.equal(Math.round(contrast("#ffffff", "#000000")), 21);
  assert.equal(contrast("#777777", "#777777"), 1);
});
