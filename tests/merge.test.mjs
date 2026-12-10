// 3 方向のまとめ（public/js/merge.js）のテスト。node --test tests/ で実行する
import { test } from "node:test";
import assert from "node:assert/strict";
import { mergeDashboards } from "../public/js/merge.js";

const clone = (v) => structuredClone(v);
const w = (id, extra = {}) => ({ id, type: "note", title: id, text: "", ...extra });
const dash = (widgets, settings = {}) => ({
  version: 2,
  title: "Dashboard",
  settings: { preset: "", ...settings },
  pages: [{ id: "home", name: "Home", widgets }],
});
const ids = (d) => d.pages[0].widgets.map((x) => x.id);
const widget = (d, id) => d.pages[0].widgets.find((x) => x.id === id);

test("自分だけが変えたときは自分の内容になる", () => {
  const base = dash([w("a"), w("b")]);
  const local = clone(base);
  local.pages[0].widgets[0].text = "mine";
  const merged = mergeDashboards(base, local, clone(base));
  assert.equal(widget(merged, "a").text, "mine");
});

test("別々のウィジェットを変えたときは両方の変更が残る", () => {
  const base = dash([w("a"), w("b")]);
  const local = clone(base);
  const remote = clone(base);
  local.pages[0].widgets[0].text = "mine";
  remote.pages[0].widgets[1].text = "theirs";
  const merged = mergeDashboards(base, local, remote);
  assert.equal(widget(merged, "a").text, "mine");
  assert.equal(widget(merged, "b").text, "theirs");
});

test("同じウィジェットを両方が変えたときは自分の内容になる", () => {
  const base = dash([w("a")]);
  const local = clone(base);
  const remote = clone(base);
  local.pages[0].widgets[0].text = "mine";
  remote.pages[0].widgets[0].text = "theirs";
  assert.equal(widget(mergeDashboards(base, local, remote), "a").text, "mine");
});

test("両方が追加したウィジェットはどちらも残る", () => {
  const base = dash([w("a")]);
  const local = clone(base);
  const remote = clone(base);
  local.pages[0].widgets.push(w("mine"));
  remote.pages[0].widgets.push(w("theirs"));
  assert.deepEqual(ids(mergeDashboards(base, local, remote)).sort(), ["a", "mine", "theirs"]);
});

test("相手が消したウィジェットは、自分が変えていなければ消える", () => {
  const base = dash([w("a"), w("b")]);
  const remote = clone(base);
  remote.pages[0].widgets.splice(1, 1);
  assert.deepEqual(ids(mergeDashboards(base, clone(base), remote)), ["a"]);
});

test("相手が消したウィジェットでも、自分が変えていれば残る", () => {
  const base = dash([w("a"), w("b")]);
  const local = clone(base);
  const remote = clone(base);
  local.pages[0].widgets[1].text = "mine";
  remote.pages[0].widgets.splice(1, 1);
  assert.deepEqual(ids(mergeDashboards(base, local, remote)), ["a", "b"]);
});

test("自分が消したウィジェットは、相手が変えていなければ消える", () => {
  const base = dash([w("a"), w("b")]);
  const local = clone(base);
  local.pages[0].widgets.splice(0, 1);
  assert.deepEqual(ids(mergeDashboards(base, local, clone(base))), ["b"]);
});

test("並び順は、自分が並べ替えていれば自分の順になる", () => {
  const base = dash([w("a"), w("b"), w("c")]);
  const local = clone(base);
  local.pages[0].widgets.reverse();
  assert.deepEqual(ids(mergeDashboards(base, local, clone(base))), ["c", "b", "a"]);
});

test("設定は項目ごとにまとめる", () => {
  const base = dash([], { preset: "", density: "normal" });
  const local = clone(base);
  const remote = clone(base);
  local.settings.preset = "glass";
  remote.settings.density = "compact";
  const merged = mergeDashboards(base, local, remote);
  assert.equal(merged.settings.preset, "glass");
  assert.equal(merged.settings.density, "compact");
});

test("ほかの端末が先に保存していた（初期レイアウトのまま開いた）ときは、相手の内容を上書きしない", () => {
  // 初めて開いた端末：初期レイアウト（default）を「もと」にしている
  const initial = dash([w("default-1"), w("default-2")]);
  const local = clone(initial);
  local.pages[0].widgets.push(w("added-here"));
  // その間に、別の端末が自分のダッシュボードを保存していた
  const remote = dash([w("remote-1")]);
  remote.pages[0].widgets[0].text = "important";
  const merged = mergeDashboards(initial, local, remote);
  assert.equal(widget(merged, "remote-1").text, "important");
  assert.ok(widget(merged, "added-here"), "この端末で足したものは残る");
  assert.equal(widget(merged, "default-1"), undefined, "触っていない初期レイアウトは持ち込まない");
});

test("見られる人を指定したタブ：中身のない印（stub）と、タブの設定（列・見られる人）をまとめる", () => {
  const base = { version: 2, title: "T", settings: {}, pages: [
    { id: "home", name: "Home", widgets: [w("a")] },
    { id: "secret", restricted: true },
  ] };
  const local = clone(base);
  local.pages[0].columns = 3;
  const remote = clone(base);
  remote.pages[0].access = { emails: ["x@example.com"], groups: [] };
  remote.pages[1] = { id: "secret", restricted: true, inaccessible: true };
  const merged = mergeDashboards(base, local, remote);
  assert.equal(merged.pages[0].columns, 3);
  assert.deepEqual(merged.pages[0].access, { emails: ["x@example.com"], groups: [] });
  assert.deepEqual(merged.pages[0].widgets.map((x) => x.id), ["a"]);
  assert.equal(merged.pages[1].id, "secret");
  assert.equal(merged.pages[1].widgets, undefined);
});
