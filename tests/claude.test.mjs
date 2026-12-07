// 「Claude のセッション」ウィジェットの URL の読み取りなど（public/js/claude.js）のテスト
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  cleanSessionTitle, nextStatus, normalizeSessions, parseClaudeUrl, sameSession, sortSessions,
} from "../public/js/claude.js";

test("parseClaudeUrl：ページの種類と ID を読み取る", () => {
  assert.deepEqual(parseClaudeUrl("https://claude.ai/code/session_01HaYBunuu5U4CHTBzrauHTV"),
    { url: "https://claude.ai/code/session_01HaYBunuu5U4CHTBzrauHTV", kind: "code", id: "session_01HaYBunuu5U4CHTBzrauHTV" });
  assert.equal(parseClaudeUrl("https://claude.ai/chat/0f1e2d3c-4b5a-6978-8a9b-0c1d2e3f4a5b").kind, "chat");
  assert.equal(parseClaudeUrl("https://claude.ai/project/abc-123").kind, "project");
  assert.equal(parseClaudeUrl("https://claude.ai/artifact/abc-123").kind, "artifact");
  assert.equal(parseClaudeUrl("https://claude.ai/public/artifacts/abc-123").id, "abc-123");
  assert.deepEqual(parseClaudeUrl("https://claude.ai/code"), { url: "https://claude.ai/code", kind: "code", id: "" });
  assert.equal(parseClaudeUrl("https://www.claude.ai/new").kind, "claude");
  assert.equal(parseClaudeUrl("https://github.com/owner/repo/pull/1").kind, "other");
});

test("parseClaudeUrl：http(s) 以外は null", () => {
  assert.equal(parseClaudeUrl("javascript:alert(1)"), null);
  assert.equal(parseClaudeUrl("not a url"), null);
  assert.equal(parseClaudeUrl(""), null);
});

test("sameSession：末尾の / やクエリの違いは同じとみなす", () => {
  assert.ok(sameSession("https://claude.ai/chat/abc", "https://claude.ai/chat/abc/"));
  assert.ok(sameSession("https://claude.ai/chat/abc?x=1#y", "https://www.claude.ai/chat/abc"));
  assert.ok(!sameSession("https://claude.ai/chat/abc", "https://claude.ai/chat/abd"));
});

test("cleanSessionTitle：末尾の「- Claude」を取り除く", () => {
  assert.equal(cleanSessionTitle("ダッシュボードの改善 - Claude"), "ダッシュボードの改善");
  assert.equal(cleanSessionTitle("Fix login | Claude Code"), "Fix login");
  assert.equal(cleanSessionTitle("Claude"), "");
  assert.equal(cleanSessionTitle(""), "");
});

test("nextStatus：進行中 → 確認待ち → 完了 → 進行中", () => {
  assert.equal(nextStatus("active"), "review");
  assert.equal(nextStatus("review"), "done");
  assert.equal(nextStatus("done"), "active");
});

test("sortSessions：状態の順、同じ状態は新しいものが上", () => {
  const sorted = sortSessions([
    { id: "a", status: "done", updated: 5 },
    { id: "b", status: "active", updated: 1 },
    { id: "c", status: "review", updated: 9 },
    { id: "d", status: "active", updated: 3 },
  ]);
  assert.deepEqual(sorted.map((s) => s.id), ["d", "b", "c", "a"]);
});

test("normalizeSessions：壊れたデータを除き、足りない値を補う", () => {
  const list = normalizeSessions([
    { id: "1", url: "https://claude.ai/chat/abc", title: "x", status: "weird", note: 3 },
    { id: "2", url: "javascript:alert(1)" },
    null,
  ]);
  assert.deepEqual(list, [{ id: "1", url: "https://claude.ai/chat/abc", title: "x", status: "active", note: "", updated: 0 }]);
  assert.deepEqual(normalizeSessions("nope"), []);
});
