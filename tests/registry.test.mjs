// ウィジェットのプラグインレジストリ（public/js/widgets/registry.js）のテスト
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import {
  buildCatalog, clampRows, clampSize, clearWidgetPlugins, defaultSizeOf, fieldValue, filterTypes, getWidgetPlugin,
  initialConfig, listWidgetPlugins, normalizeConfig, onWidgetPluginRegistered, registerWidgetPlugin, validateManifest,
} from "../public/js/widgets/registry.js";
import { registerWidget } from "../public/js/addon-api.js";

const render = () => null;
beforeEach(() => clearWidgetPlugins());

test("マニフェストの検査：必須の項目と、使えない値を知らせる", () => {
  assert.deepEqual(validateManifest({ id: "memo-board", name: "メモ", render }), []);
  const errors = validateManifest({ id: "Bad ID", name: "", configSchema: [{ name: "1x", type: "rich" }], supportedSizes: { sizes: ["huge"] } });
  assert.ok(errors.some((e) => e.includes("id")));
  assert.ok(errors.some((e) => e.includes("name")));
  assert.ok(errors.some((e) => e.includes("render")));
  assert.ok(errors.some((e) => e.includes("configSchema")));
  assert.ok(errors.some((e) => e.includes("supportedSizes")));
  assert.ok(validateManifest({ id: "ok", name: { ja: "x" }, render, configSchema: [{ name: "a" }, { name: "a" }] })
    .some((e) => e.includes("重なって")));
});

test("登録・取得・一覧と、登録を知らせる仕組み", () => {
  const seen = [];
  onWidgetPluginRegistered((p) => seen.push(p.id));
  const plugin = registerWidgetPlugin({ id: "board", name: "掲示", render, category: "team" });
  assert.equal(getWidgetPlugin("board"), plugin);
  assert.equal(plugin.source, "plugin");
  assert.ok(Object.isFrozen(plugin));
  assert.deepEqual(listWidgetPlugins().map((p) => p.id), ["board"]);
  assert.deepEqual(seen, ["board"]);
  assert.throws(() => registerWidgetPlugin({ id: "board", name: "2", render }), /すでに登録/);
  assert.throws(() => registerWidgetPlugin({ id: "x", name: "", render }), /registerWidgetPlugin/);
});

test("幅と高さ：選べるものにそろえ、いちばん近いものを選ぶ", () => {
  const plugin = registerWidgetPlugin({
    id: "wide", name: "w", render, supportedSizes: { sizes: ["l", "xl"], rows: [1, 2] }, defaultSize: { size: "xl", rows: 1 },
  });
  assert.deepEqual(defaultSizeOf(plugin), { size: "xl", rows: 1 });
  assert.equal(clampSize("s", plugin), "l");
  assert.equal(clampSize("xl", plugin), "xl");
  assert.equal(clampSize("??", plugin), "xl");
  assert.equal(clampRows(4, plugin), 2);
  assert.equal(clampRows("x", plugin), 1);
  assert.deepEqual(defaultSizeOf(null), { size: "m", rows: 2 });
});

test("設定欄の値をそろえる（数値の範囲・選択肢・チェック）", () => {
  assert.equal(fieldValue({ name: "n", type: "number", min: 1, max: 5, default: 3 }, "9"), 5);
  assert.equal(fieldValue({ name: "n", type: "number", default: 3 }, ""), 3);
  assert.equal(fieldValue({ name: "s", type: "select", options: ["a", { value: "b", label: "B" }], default: "b" }, "z"), "b");
  assert.equal(fieldValue({ name: "c", type: "checkbox", default: true }, undefined), true);
  assert.equal(fieldValue({ name: "t", type: "text" }, "  x  "), "x");
  assert.equal(fieldValue({ name: "t", type: "textarea" }, "  x  "), "  x  ");
});

test("初期値は configSchema の default → defaultConfig の順で、defaultConfig は複製される", () => {
  const defaultConfig = { items: [{ a: 1 }] };
  const plugin = registerWidgetPlugin({
    id: "cfg", name: "c", render, defaultConfig,
    configSchema: [{ name: "limit", type: "number", default: 5 }, { name: "mode", type: "select", options: ["a", "b"] }],
  });
  const config = initialConfig(plugin);
  assert.deepEqual(config, { limit: 5, mode: "a", items: [{ a: 1 }] });
  assert.notEqual(config.items, defaultConfig.items);
  assert.deepEqual(normalizeConfig(plugin, { limit: "7", mode: "zzz", other: 1 }), { limit: 7, mode: "a", other: 1 });
});

test("追加カタログ：分類の順に並べ、知らない分類はアドオンにまとめる", () => {
  for (const [id, category] of [["a1", "time"], ["b1", "basic"], ["c1", "mystery"], ["d1", "team"], ["e1", "basic"]]) {
    registerWidgetPlugin({ id, name: id, render, category });
  }
  assert.deepEqual(buildCatalog(listWidgetPlugins()), [
    { id: "basic", types: ["b1", "e1"] }, { id: "team", types: ["d1"] }, { id: "time", types: ["a1"] }, { id: "addon", types: ["c1"] },
  ]);
  assert.deepEqual(filterTypes(["a1", "b1"], "B", (t) => t), ["b1"]);
  assert.deepEqual(filterTypes(["a1", "b1"], "  ", (t) => t), ["a1", "b1"]);
});

test("以前の書き方（registerWidget）も、マニフェストに直して登録できる", () => {
  const plugin = registerWidget({
    type: "countdown", name: { ja: "カウントダウン", en: "Countdown" }, render,
    fields: [{ name: "date", type: "date" }], defaultRows: 1, minSize: { size: "m", rows: 2 },
  });
  assert.equal(plugin.source, "addon");
  assert.deepEqual(plugin.supportedSizes, { sizes: ["m", "l", "xl"], rows: [2, 3, 4] });
  assert.deepEqual(plugin.configSchema.map((f) => f.name), ["date"]);
  const fixed = registerWidget({ type: "fixed", name: "f", render, fixedRows: 1 });
  assert.deepEqual(fixed.supportedSizes.rows, [1]);
});
