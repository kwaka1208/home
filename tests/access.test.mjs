// 階層型のアクセス権限（public/js/access.js）のテスト
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  canAccessPage, combineFromStorage, expandReaders, formatGroupMap, isAdminEmail, isMemberEmail, isRestricted,
  normalizeTeamConfig, parseDomainList, parseEmailList, parseGroupMap, restoreHiddenPages, splitForStorage, splitVisiblePages,
} from "../public/js/access.js";

test("メールアドレス・ドメインの一覧：小文字・重複なし・正しくないものは捨てる", () => {
  assert.deepEqual(parseEmailList("A@Example.com, a@example.com\nb@x.jp、bad"), ["a@example.com", "b@x.jp"]);
  assert.deepEqual(parseDomainList(["@Example.COM", "*.corp.example.jp", "nope", "example.com"]), ["example.com", "corp.example.jp"]);
});

test("グループの対応表：書く・読む", () => {
  const map = parseGroupMap("dev@example.com: a@example.com, b@example.com\n\nnot a line\nDEV@example.com：c@example.com");
  assert.deepEqual(map, { "dev@example.com": ["a@example.com", "b@example.com", "c@example.com"] });
  assert.deepEqual(parseGroupMap(formatGroupMap(map)), map);
});

test("チーム設定をそろえる（知らない値は安全な側へ）", () => {
  const config = normalizeTeamConfig({ allowedDomains: "example.com", members: ["X@y.jp"], editPolicy: "everyone", groups: { "G@x.jp": "a@x.jp b@x.jp" } });
  assert.deepEqual(config, {
    allowedDomains: ["example.com"], members: ["x@y.jp"], admins: [], groups: { "g@x.jp": ["a@x.jp", "b@x.jp"] }, editPolicy: "members",
  });
  assert.deepEqual(normalizeTeamConfig(null).allowedDomains, []);
});

test("第 1 階層：ドメイン・メンバー・管理者。ドメインが空ならドメインでは誰も入れない", () => {
  const config = normalizeTeamConfig({ allowedDomains: ["example.com"], members: ["guest@other.jp"], admins: ["boss@other.jp"] });
  assert.ok(isMemberEmail(config, "someone@example.com"));
  assert.ok(!isMemberEmail(config, "someone@sub.example.com"));
  assert.ok(isMemberEmail(config, "GUEST@other.jp"));
  assert.ok(isMemberEmail(config, "boss@other.jp"));
  assert.ok(!isMemberEmail(config, "stranger@other.jp"));
  assert.ok(isAdminEmail(config, "owner@x.jp", ["Owner@x.jp"]));
  assert.ok(!isAdminEmail(config, "someone@example.com"));

  const empty = normalizeTeamConfig({});
  assert.ok(!isMemberEmail(empty, "someone@example.com"));
  assert.ok(isMemberEmail(empty, "owner@x.jp", ["owner@x.jp"]));
  assert.ok(!isMemberEmail(empty, ""));
});

test("第 2 階層：指定のないタブは全員、指定したタブはアカウントかグループのメンバーと管理者だけ", () => {
  const groups = { "dev@example.com": ["a@example.com"] };
  const open = { id: "p1", widgets: [] };
  const restricted = { id: "p2", widgets: [], access: { emails: ["b@example.com"], groups: ["dev@example.com"] } };
  assert.ok(!isRestricted(open));
  assert.ok(isRestricted(restricted));
  assert.ok(canAccessPage(open, { email: "z@example.com", isAdmin: false, groups }));
  assert.ok(canAccessPage(restricted, { email: "a@example.com", isAdmin: false, groups }));
  assert.ok(canAccessPage(restricted, { email: "B@example.com", isAdmin: false, groups }));
  assert.ok(!canAccessPage(restricted, { email: "z@example.com", isAdmin: false, groups }));
  assert.ok(canAccessPage(restricted, { email: "z@example.com", isAdmin: true, groups }));
  // 中身を読めなかったタブ（stub）は、管理者でも開けない
  assert.ok(!canAccessPage({ id: "p3", restricted: true, inaccessible: true }, { email: "z@example.com", isAdmin: true, groups }));
  assert.deepEqual(expandReaders(restricted.access, groups), ["a@example.com", "b@example.com"]);
});

test("見られないタブを隠し、保存するときに元の位置へ戻す", () => {
  const pages = [{ id: "a" }, { id: "b", secret: true }, { id: "c" }, { id: "d", secret: true }];
  const { visible, hidden } = splitVisiblePages(pages, (p) => !p.secret);
  assert.deepEqual(visible.map((p) => p.id), ["a", "c"]);
  assert.deepEqual(restoreHiddenPages(visible, hidden).map((p) => p.id), ["a", "b", "c", "d"]);
  // 直前のタブが消えていたら末尾へ、先頭のものは先頭へ
  const first = splitVisiblePages([{ id: "s", secret: true }, { id: "x" }], (p) => !p.secret);
  assert.deepEqual(restoreHiddenPages([{ id: "y" }, ...first.visible], first.hidden).map((p) => p.id), ["s", "y", "x"]);
  assert.deepEqual(restoreHiddenPages([{ id: "c" }], hidden).map((p) => p.id), ["c", "d", "b"]);
});

test("保存の形：指定したタブは tabs/ に分け、共有には印だけ残す。読み込むときに戻す", () => {
  const data = {
    title: "T",
    pages: [
      { id: "a", widgets: [{ id: "w1" }] },
      { id: "b", widgets: [{ id: "w2" }], access: { emails: ["x@y.jp"], groups: [] } },
      { id: "c", restricted: true, inaccessible: true },
    ],
  };
  const { shared, tabs } = splitForStorage(data);
  assert.deepEqual(shared.pages, [data.pages[0], { id: "b", restricted: true }, { id: "c", restricted: true }]);
  assert.deepEqual(tabs.map((p) => p.id), ["b"]);
  const combined = combineFromStorage(shared, new Map([["b", data.pages[1]]]));
  assert.deepEqual(combined.pages[1], data.pages[1]);
  assert.deepEqual(combined.pages[2], { id: "c", restricted: true, inaccessible: true });
  assert.equal(combined.title, "T");
});
