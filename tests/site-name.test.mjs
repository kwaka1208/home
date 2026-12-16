import { test } from "node:test";
import assert from "node:assert/strict";
import { siteName } from "../public/js/site-name.js";

test("ドメインの末尾と www を外す", () => {
  assert.equal(siteName("https://chatgpt.com/"), "chatgpt");
  assert.equal(siteName("https://www.example.com/path"), "example");
  assert.equal(siteName("https://www2.example.org/"), "example");
});

test("サブドメインは残す", () => {
  assert.equal(siteName("https://gemini.google.com/app"), "gemini.google");
  assert.equal(siteName("https://notebooklm.google.com/"), "notebooklm.google");
});

test("co.jp などの 2 段のドメインも外す", () => {
  assert.equal(siteName("https://www.amazon.co.jp/"), "amazon");
  assert.equal(siteName("https://example.ne.jp/"), "example");
  assert.equal(siteName("https://news.bbc.co.uk/"), "news.bbc");
  assert.equal(siteName("https://co.jp/"), "co");
});

test("IP アドレス・localhost・読めない URL", () => {
  assert.equal(siteName("http://192.168.0.1/"), "192.168.0.1");
  assert.equal(siteName("http://localhost:8080/"), "localhost");
  assert.equal(siteName("mailto:a@example.com"), "");
  assert.equal(siteName("not a url"), "");
});

import { breakPoints } from "../public/js/site-name.js";

test("日本語は語のまとまりで区切り、助詞やカタカナ語は分けない", () => {
  assert.deepEqual(breakPoints("社内ポータル"), ["社内", "ポータル"]);
  assert.deepEqual(breakPoints("経費精算と稟議の申請").join("|"), "経費|精算と|稟議の|申請");
  assert.deepEqual(breakPoints("お知らせ（全社）").at(-1), "（全社）");
  assert.ok(!breakPoints("マニュアル・規程集").includes("集"));
});

test("ドットでつながった名前はドットの前で区切る。英語はそのまま", () => {
  assert.deepEqual(breakPoints("gemini.google"), ["gemini", ".google"]);
  assert.deepEqual(breakPoints("Project Board"), ["Project Board"]);
  assert.deepEqual(breakPoints("v1.2 notes"), ["v1.2 notes"]);
});

test("カタカナの切れ端はつなぎ、3 文字以上の語どうしは区切る", () => {
  assert.deepEqual(breakPoints("スキャンデータ"), ["スキャン", "データ"]);
  assert.deepEqual(breakPoints("GitHub リポジトリ"), ["GitHub ", "リポジトリ"]);
  assert.deepEqual(breakPoints("ドキュメント"), ["ドキュメント"]);
});
