// 荷物の追跡（public/js/yamato.js）のテスト
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  formatTrackingNumber, normalizeRecent, parseTrackingNumbers, rememberNumbers, trackingCheckDigitOk, yamatoUrl, YAMATO_RECENT,
} from "../public/js/yamato.js";

test("番号を取り出す：全角・ハイフン・区切りに対応し、桁数の合わないものを分ける", () => {
  const { valid, invalid } = parseTrackingNumbers("１２３４-５６７８-９０１２, 1234567890 123, 1234567890");
  assert.deepEqual(valid, ["123456789012", "1234567890"]);
  assert.deepEqual(invalid, ["123"]);
});

test("12 桁の確認用の数字", () => {
  const base = "12345678901";
  const good = base + String(Number(BigInt(base) % 7n));
  assert.ok(trackingCheckDigitOk(good));
  assert.ok(!trackingCheckDigitOk(base + String((Number(BigInt(base) % 7n) + 1) % 10)));
  assert.ok(trackingCheckDigitOk("1234567890"));
});

test("表示と URL", () => {
  assert.equal(formatTrackingNumber("123456789012"), "1234-5678-9012");
  assert.match(yamatoUrl("123456789012"), /id=123456789012$/);
});

test("最近調べた番号：新しいものを先頭に、重なりをまとめ、上限まで", () => {
  assert.deepEqual(normalizeRecent([{ number: "1234567890", at: "3" }, { number: "abc" }, null]), [{ number: "1234567890", at: 3 }]);
  const recent = rememberNumbers([{ number: "1111111111", at: 1 }, { number: "2222222222", at: 2 }], ["2222222222"], 9);
  assert.deepEqual(recent.map((r) => r.number), ["2222222222", "1111111111"]);
  const many = Array.from({ length: 20 }, (_, i) => String(1000000000 + i));
  assert.equal(rememberNumbers([], many).length, YAMATO_RECENT);
});
