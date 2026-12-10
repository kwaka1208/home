// リンクのパーツ（public/js/widgets/link-parts.js）と標準パーツ、ヤマトの移行のテスト
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createPart, getLinkPart, itemSearchText, itemUrl, listLinkParts, migrateYamatoWidget, normalizeItems, partTypeOf, registerLinkPart,
} from "../public/js/widgets/link-parts.js";
import { fillTemplate } from "../public/js/plugins/standard-parts.js";

const safeUrl = (v) => (typeof v === "string" && /^https?:\/\//.test(v) ? v : null);
let n = 0;
const uid = () => `id${++n}`;

test("標準パーツが登録されている", () => {
  const ids = listLinkParts().map((p) => p.id);
  for (const id of ["text", "card", "param", "heading", "divider", "yamato"]) assert.ok(ids.includes(id), id);
});

test("パーツの id は link 以外・重なり不可、設定欄に id / part は使えない", () => {
  assert.throws(() => registerLinkPart({ id: "link", name: "x", render: () => null }));
  assert.throws(() => registerLinkPart({ id: "text", name: "x", render: () => null }));
  assert.throws(() => registerLinkPart({ id: "zz-part", name: "x", render: () => null, configSchema: [{ name: "part" }] }));
});

test("items をそろえる：リンクは URL が正しいものだけ、パーツは設定欄をそろえ、知らないパーツは残す", () => {
  const items = normalizeItems([
    { id: "a", title: "OK", url: "https://example.com" },
    { title: "NG", url: "javascript:alert(1)" },
    { id: "b", part: "link", url: "https://example.org" },
    { id: "c", part: "card", url: "https://example.net", tone: "rainbow" },
    { id: "d", part: "card", url: "ftp://nope" },
    { id: "e", part: "heading", text: "  見出し " },
    { id: "f", part: "future-part", any: 1 },
    null,
  ], { safeUrl, uid });
  assert.deepEqual(items.map((i) => i.id), ["a", "b", "c", "e", "f"]);
  assert.equal(items[1].part, undefined);
  assert.equal(items[2].tone, "info");
  assert.equal(items[3].text, "見出し");
  assert.deepEqual(items[4], { id: "f", part: "future-part", any: 1 });
  assert.equal(partTypeOf(items[0]), "link");
  assert.equal(partTypeOf(items[2]), "card");
});

test("検索の文字と開く URL", () => {
  assert.match(itemSearchText({ title: "Docs", url: "https://x.example" }), /docs https:\/\/x\.example/);
  assert.match(itemSearchText({ part: "card", title: "Wiki", url: "https://w", description: "社内", badge: "新着" }), /wiki/);
  assert.equal(itemUrl({ part: "card", url: "https://w.example" }, safeUrl), "https://w.example");
  assert.equal(itemUrl({ part: "heading", text: "x" }, safeUrl), null);
});

test("新しいパーツの初期値", () => {
  const card = createPart(getLinkPart("card"), "p1");
  assert.equal(card.id, "p1");
  assert.equal(card.part, "card");
  assert.equal(card.tone, "info");
});

test("パラメーター付きリンク：{q} / %s を置き換え、なければ末尾に足す", () => {
  assert.equal(fillTemplate("https://s.example/?q={q}", "a b&c"), "https://s.example/?q=a%20b%26c");
  assert.equal(fillTemplate("https://s.example/%s/detail", "12"), "https://s.example/12/detail");
  assert.equal(fillTemplate("https://s.example/?id=", "x"), "https://s.example/?id=x");
});

test("ヤマトのウィジェットは、追跡パーツ入りのリンク集に移す（大きさ・色・履歴を引き継ぐ）", () => {
  const old = { id: "y1", type: "yamato", title: "", size: "s", rows: 1, accent: "#ff0000", recent: [{ number: "123456789012", at: 5 }, { number: "x" }] };
  const next = migrateYamatoWidget(old, { title: "荷物の追跡" });
  assert.equal(next.type, "links");
  assert.equal(next.title, "荷物の追跡");
  assert.equal(next.size, "s");
  assert.equal(next.accent, "#ff0000");
  assert.equal(next.recent, undefined);
  assert.deepEqual(next.items, [{ id: "y1-tracking", part: "yamato", recent: [{ number: "123456789012", at: 5 }] }]);
  const kept = migrateYamatoWidget({ ...old, title: "宅配便" });
  assert.equal(kept.title, "宅配便");
  const links = { id: "l", type: "links", items: [] };
  assert.equal(migrateYamatoWidget(links), links);
  // 移したあとの items は normalizeItems を通しても消えない
  assert.equal(normalizeItems(next.items, { safeUrl, uid }).length, 1);
});
