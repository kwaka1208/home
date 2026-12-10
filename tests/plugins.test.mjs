// 標準プラグイン（お知らせ・ステータス一覧）のテスト
import { test } from "node:test";
import assert from "node:assert/strict";
import { getWidgetPlugin, initialConfig } from "../public/js/widgets/registry.js";
import { isExpired, normalizePosts, sortPosts } from "../public/js/plugins/announcement.js";
import { countByStatus, normalizeItems, STATUSES } from "../public/js/plugins/status.js";

let n = 0;
const uid = () => `u${++n}`;

test("プラグインとして登録され、チームの分類に入る", () => {
  for (const id of ["announcement", "status"]) {
    const plugin = getWidgetPlugin(id);
    assert.ok(plugin, id);
    assert.equal(plugin.category, "team");
    assert.equal(typeof plugin.render, "function");
  }
  assert.deepEqual(initialConfig(getWidgetPlugin("announcement")).posts, []);
});

test("お知らせ：そろえる・並べる・掲載期限", () => {
  const posts = normalizePosts([
    { title: "a", level: "info", postedAt: "2026-01-02" },
    { title: "b", level: "urgent", postedAt: "2026-01-01" },
    { title: "c", level: "nope", pinned: 1, postedAt: "bad" },
    { nothing: true },
  ], uid);
  assert.equal(posts.length, 3);
  assert.equal(posts[2].level, "info");
  assert.equal(posts[2].postedAt, "");
  assert.deepEqual(sortPosts(posts).map((p) => p.title), ["c", "b", "a"]);
  assert.ok(isExpired({ expiresAt: "2026-01-01" }, "2026-01-02"));
  assert.ok(!isExpired({ expiresAt: "2026-01-02" }, "2026-01-02"));
  assert.ok(!isExpired({ expiresAt: "" }, "2026-01-02"));
});

test("ステータス一覧：知らない状態は「不明」、件数を数える", () => {
  const items = normalizeItems([{ name: " API ", status: "ok" }, { name: "DB", status: "on fire" }, { name: "" }], uid);
  assert.deepEqual(items.map((i) => [i.name, i.status]), [["API", "ok"], ["DB", "unknown"]]);
  const counts = countByStatus(items);
  assert.deepEqual(Object.keys(counts), STATUSES);
  assert.equal(counts.ok, 1);
  assert.equal(counts.unknown, 1);
});
