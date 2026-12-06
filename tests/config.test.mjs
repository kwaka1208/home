// 文言ファイルと設定値の食い違いを見つけるテスト
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { MAX_JSON_LENGTH } from "../public/js/storage.js";

const localesDir = new URL("../public/js/locales/", import.meta.url);
const placeholders = (text) => [...String(text).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

test("すべての言語ファイルに、英語と同じキーと {…} がある", async () => {
  const en = (await import(new URL("en.js", localesDir))).default;
  for (const file of await readdir(localesDir)) {
    if (!file.endsWith(".js") || file === "en.js") continue;
    const messages = (await import(new URL(file, localesDir))).default;
    assert.deepEqual(Object.keys(messages).filter((k) => !(k in en)), [], `${file} にだけあるキー`);
    assert.deepEqual(Object.keys(en).filter((k) => !(k in messages)), [], `${file} に足りないキー`);
    for (const k of Object.keys(en)) {
      assert.deepEqual(placeholders(messages[k]), placeholders(en[k]), `${file} の ${k} の {…}`);
    }
  }
});

test("保存できる大きさの上限が firestore.rules と同じ", async () => {
  const rules = await readFile(new URL("../firestore.rules", import.meta.url), "utf8");
  const limit = Number(rules.match(/json\.size\(\)\s*<\s*(\d+)/)?.[1]);
  assert.equal(MAX_JSON_LENGTH, limit);
});
