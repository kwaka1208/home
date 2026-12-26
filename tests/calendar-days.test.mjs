import { test } from "node:test";
import assert from "node:assert/strict";
import {
  dayOfYear, holidayName, isoWeek, japaneseHolidays, monthGrid, parseYmd, weekDays, ymd,
} from "../public/js/calendar-days.js";

const list = (year) => [...japaneseHolidays(year)].map(([day, name]) => `${day} ${name.ja}`);

test("2026 年の祝日（振替休日と国民の休日を含む）", () => {
  assert.deepEqual(list(2026), [
    "2026-01-01 元日", "2026-01-12 成人の日", "2026-02-11 建国記念の日", "2026-02-23 天皇誕生日",
    "2026-03-20 春分の日", "2026-04-29 昭和の日", "2026-05-03 憲法記念日", "2026-05-04 みどりの日",
    "2026-05-05 こどもの日", "2026-05-06 振替休日", "2026-07-20 海の日", "2026-08-11 山の日",
    "2026-09-21 敬老の日", "2026-09-22 国民の休日", "2026-09-23 秋分の日", "2026-10-12 スポーツの日",
    "2026-11-03 文化の日", "2026-11-23 勤労感謝の日",
  ]);
});

test("2025 年の祝日（日曜の祝日は次の平日が休み）", () => {
  assert.deepEqual(list(2025), [
    "2025-01-01 元日", "2025-01-13 成人の日", "2025-02-11 建国記念の日", "2025-02-23 天皇誕生日",
    "2025-02-24 振替休日", "2025-03-20 春分の日", "2025-04-29 昭和の日", "2025-05-03 憲法記念日",
    "2025-05-04 みどりの日", "2025-05-05 こどもの日", "2025-05-06 振替休日", "2025-07-21 海の日",
    "2025-08-11 山の日", "2025-09-15 敬老の日", "2025-09-23 秋分の日", "2025-10-13 スポーツの日",
    "2025-11-03 文化の日", "2025-11-23 勤労感謝の日", "2025-11-24 振替休日",
  ]);
});

test("オリンピックの年は祝日が移る", () => {
  assert.equal(holidayName(new Date(2021, 6, 22)), "海の日");
  assert.equal(holidayName(new Date(2021, 6, 23)), "スポーツの日");
  assert.equal(holidayName(new Date(2021, 7, 9)), "振替休日");
  assert.equal(holidayName(new Date(2021, 9, 11)), "");
});

test("春分・秋分の日と英語の名前", () => {
  assert.equal(holidayName(new Date(2024, 2, 20)), "春分の日");
  assert.equal(holidayName(new Date(2024, 8, 22)), "秋分の日");
  assert.equal(holidayName(new Date(2024, 8, 23)), "振替休日");
  assert.equal(holidayName(new Date(2027, 2, 21), "en"), "Vernal Equinox Day");
  assert.equal(holidayName(new Date(2026, 11, 24)), "");
});

test("週は日曜始まりと月曜始まりを選べる", () => {
  const day = new Date(2026, 11, 24); // 木曜
  assert.deepEqual(weekDays(day, 0).map(ymd), [
    "2026-12-20", "2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24", "2026-12-25", "2026-12-26",
  ]);
  assert.equal(ymd(weekDays(day, 1)[0]), "2026-12-21");
  assert.equal(ymd(weekDays(new Date(2026, 11, 20), 1)[0]), "2026-12-14");
});

test("月間の表は、その月が収まる週の数だけ並べる", () => {
  const feb = monthGrid(new Date(2026, 1, 10), 0); // 2026 年 2 月は日曜始まりでちょうど 4 週
  assert.equal(feb.length, 4);
  assert.equal(ymd(feb[0][0]), "2026-02-01");
  const aug = monthGrid(new Date(2026, 7, 1), 0); // 土曜始まりで 31 日まで → 6 週
  assert.equal(aug.length, 6);
  assert.equal(ymd(aug[0][0]), "2026-07-26");
  assert.equal(ymd(aug[5][6]), "2026-09-05");
  assert.ok(monthGrid(new Date(2026, 11, 1), 1).every((week) => week[0].getDay() === 1));
});

test("年の何日目・ISO の週番号・日付の読み込み", () => {
  assert.equal(dayOfYear(new Date(2026, 0, 1)), 1);
  assert.equal(dayOfYear(new Date(2026, 11, 31)), 365);
  assert.equal(isoWeek(new Date(2026, 0, 1)), 1);
  assert.equal(isoWeek(new Date(2026, 11, 24)), 52);
  assert.equal(isoWeek(new Date(2027, 0, 1)), 53);
  assert.equal(ymd(/** @type {Date} */ (parseYmd("2026-02-28"))), "2026-02-28");
  assert.equal(parseYmd("2026-02-30"), null);
  assert.equal(parseYmd("today"), null);
});
