import { test } from "node:test";
import assert from "node:assert/strict";
import { searchEntries, snippet } from "../public/js/palette.js";

const entries = [
  { kind: "todo", title: "メールを返す" },
  { kind: "link", title: "GitHub", detail: "github.com" },
  { kind: "action", title: "ウィジェットを追加" },
  { kind: "tab", title: "仕事" },
  { kind: "note", title: "メモ", text: "GitHub の設定を見直す" },
  { kind: "session", title: "Fix login bug", detail: "claude.ai/code" },
];

test("空の検索語では操作とタブだけを元の順で返す", () => {
  assert.deepEqual(searchEntries(entries, "  ").map((e) => e.kind), ["action", "tab"]);
});

test("名前が語で始まるものを先に、本文だけで当たるものを後に出す", () => {
  const result = searchEntries(entries, "git");
  assert.deepEqual(result.map((e) => e.kind), ["link", "note"]);
});

test("大文字・小文字を区別せず、すべての語が当てはまるものだけを返す", () => {
  assert.deepEqual(searchEntries(entries, "LOGIN fix").map((e) => e.title), ["Fix login bug"]);
  assert.equal(searchEntries(entries, "login zzz").length, 0);
});

test("同じ当てはまり方なら種類の順に並べる", () => {
  const list = [{ kind: "todo", title: "abc" }, { kind: "link", title: "abd" }];
  assert.deepEqual(searchEntries(list, "ab").map((e) => e.kind), ["link", "todo"]);
});

test("limit で件数を絞る", () => {
  const list = Array.from({ length: 10 }, (_, i) => ({ kind: "link", title: `item ${i}` }));
  assert.equal(searchEntries(list, "item", { limit: 3 }).length, 3);
});

test("snippet は語のあたりを切り出し、前後に … を付ける", () => {
  const text = "a".repeat(100) + " target " + "b".repeat(100);
  const part = snippet(text, "target", 30);
  assert.ok(part.startsWith("…") && part.endsWith("…"));
  assert.ok(part.includes("target"));
  assert.equal(snippet("短い文", "x"), "短い文");
  assert.equal(snippet("x".repeat(70), "", 60), "x".repeat(60) + "…");
});
