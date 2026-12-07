// 「ウィジェットを追加」の分類（public/js/widget-catalog.js）のテスト
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { WIDGET_CATEGORIES, WIDGET_ICONS, catalogWithAddons, filterTypes } from "../public/js/widget-catalog.js";

const builtins = async () => {
  // app.js の WIDGET_TYPES に並んでいる組み込みの種類
  const source = await readFile(new URL("../public/js/app.js", import.meta.url), "utf8");
  const block = source.match(/const WIDGET_TYPES = \{([\s\S]*?)\};/)[1];
  return [...block.matchAll(/^\s*(\w+):/gm)].map((m) => m[1]);
};

test("組み込みの種類は、どれも 1 つの分類にだけ入っていて、アイコンがある", async () => {
  const all = WIDGET_CATEGORIES.flatMap((c) => c.types);
  const types = await builtins();
  assert.deepEqual([...all].sort(), [...types].sort());
  assert.equal(new Set(all).size, all.length, "同じ種類が 2 つの分類に入っている");
  for (const type of types) assert.ok(WIDGET_ICONS[type], `${type} のアイコン`);
});

test("すべての種類に、言語ごとの説明と分類の名前がある", async () => {
  for (const lang of ["ja", "en"]) {
    const messages = (await import(new URL(`../public/js/locales/${lang}.js`, import.meta.url))).default;
    for (const type of await builtins()) assert.ok(messages[`picker.desc.${type}`], `${lang}: picker.desc.${type}`);
    for (const c of [...WIDGET_CATEGORIES.map((x) => x.id), "addon"]) assert.ok(messages[`category.${c}`], `${lang}: category.${c}`);
  }
});

test("アドオンは category があればその分類、なければ「アドオン」に入る", () => {
  const catalog = catalogWithAddons([{ type: "countdown" }, { type: "stock", category: "media" }, { type: "x", category: "nope" }]);
  assert.deepEqual(catalog.find((c) => c.id === "addon").types, ["countdown", "x"]);
  assert.ok(catalog.find((c) => c.id === "media").types.includes("stock"));
  assert.equal(catalogWithAddons([]).some((c) => c.id === "addon"), false, "アドオンがなければ分類を出さない");
});

test("filterTypes：名前・説明で絞り込む（空白区切りはすべて含むもの）", () => {
  const text = { links: "リンク集 よく使うサイト", calendar: "Google カレンダー 予定", mail: "Gmail 未読" };
  const f = (q) => filterTypes(Object.keys(text), q, (type) => text[type]);
  assert.deepEqual(f(""), ["links", "calendar", "mail"]);
  assert.deepEqual(f("予定"), ["calendar"]);
  assert.deepEqual(f("gmail"), ["mail"]);
  assert.deepEqual(f("google 予定"), ["calendar"]);
  assert.deepEqual(f("cal"), ["calendar"], "種類の名前（英語）でも見つかる");
});
