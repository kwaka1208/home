// リンクのパーツ（public/js/widgets/link-parts.js）と標準パーツ、なくしたパーツの取り除きのテスト
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createPart, getLinkPart, itemSearchText, itemUrl, listLinkParts, isRemovedWidget, normalizeItems, partTypeOf, registerLinkPart,
} from "../public/js/widgets/link-parts.js";
import { fillTemplate } from "../public/js/plugins/standard-parts.js";

const safeUrl = (v) => (typeof v === "string" && /^https?:\/\//.test(v) ? v : null);
let n = 0;
const uid = () => `id${++n}`;

test("標準パーツが登録されている", () => {
  const ids = listLinkParts().map((p) => p.id);
  for (const id of ["text", "card", "param", "heading", "divider"]) assert.ok(ids.includes(id), id);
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

test("なくした荷物の追跡は、読み込むときに捨てる", () => {
  assert.ok(!listLinkParts().some((p) => p.id === "yamato"));
  // パーツとして入っていたものは消え、ほかのリンクは残る
  const items = [{ id: "a", url: "https://example.com/" }, { id: "y", part: "yamato", recent: [] }];
  assert.deepEqual(normalizeItems(items, { safeUrl, uid }).map((i) => i.id), ["a"]);
  // 古いウィジェットと、追跡だけが入っていたリンク集は丸ごと捨てる
  assert.equal(isRemovedWidget({ id: "w", type: "yamato", recent: [] }), true);
  assert.equal(isRemovedWidget({ id: "l", type: "links", items: [{ id: "y", part: "yamato" }] }), true);
  // ほかのものが入っているリンク集や、空のリンク集は残す
  assert.equal(isRemovedWidget({ id: "l", type: "links", items }), false);
  assert.equal(isRemovedWidget({ id: "e", type: "links", items: [] }), false);
  assert.equal(isRemovedWidget({ id: "n", type: "note" }), false);
});
