// @ts-check
/**
 * calendar-days.js — カレンダーの日付の計算（日本の祝日・週・月の並び）
 *
 * 画面に関わらない関数だけを置いているので、tests/ から直接テストできます。
 * 日付はすべて、その土地の 0 時の Date で扱います（時刻は見ません）。
 */

/** 表示のしかた：日めくり・週間・月間 */
export const CALENDAR_VIEWS = /** @type {const} */ (["day", "week", "month"]);

/** 祝日の名前（日本語・英語） */
const NAMES = {
  newYear: { ja: "元日", en: "New Year's Day" },
  comingOfAge: { ja: "成人の日", en: "Coming of Age Day" },
  foundation: { ja: "建国記念の日", en: "National Foundation Day" },
  emperor: { ja: "天皇誕生日", en: "Emperor's Birthday" },
  vernal: { ja: "春分の日", en: "Vernal Equinox Day" },
  showa: { ja: "昭和の日", en: "Showa Day" },
  constitution: { ja: "憲法記念日", en: "Constitution Day" },
  greenery: { ja: "みどりの日", en: "Greenery Day" },
  children: { ja: "こどもの日", en: "Children's Day" },
  marine: { ja: "海の日", en: "Marine Day" },
  mountain: { ja: "山の日", en: "Mountain Day" },
  respectAged: { ja: "敬老の日", en: "Respect for the Aged Day" },
  autumnal: { ja: "秋分の日", en: "Autumnal Equinox Day" },
  sports: { ja: "スポーツの日", en: "Sports Day" },
  culture: { ja: "文化の日", en: "Culture Day" },
  labor: { ja: "勤労感謝の日", en: "Labor Thanksgiving Day" },
  substitute: { ja: "振替休日", en: "Substitute Holiday" },
  citizens: { ja: "国民の休日", en: "Citizens' Holiday" },
};

/** YYYY-MM-DD（その土地の日付） */
export function ymd(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** YYYY-MM-DD を Date（0 時）にする。読めなければ null */
export function parseYmd(text) {
  const m = String(text || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const date = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return ymd(date) === text ? date : null;
}

/** その日の 0 時 */
export function startOfDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

/** n 日あと（前なら負の数） */
export function addDays(date, n) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + n);
}

/** n か月あとの 1 日 */
export function addMonths(date, n) {
  return new Date(date.getFullYear(), date.getMonth() + n, 1);
}

/** 同じ日か */
export function sameDay(a, b) {
  return ymd(a) === ymd(b);
}

/** その週の最初の日（weekStart: 0 = 日曜始まり、1 = 月曜始まり） */
export function startOfWeek(date, weekStart = 0) {
  const diff = (date.getDay() - weekStart + 7) % 7;
  return addDays(startOfDay(date), -diff);
}

/** その日を含む 1 週間（7 日） */
export function weekDays(date, weekStart = 0) {
  const first = startOfWeek(date, weekStart);
  return Array.from({ length: 7 }, (_, i) => addDays(first, i));
}

/**
 * 月間の表に並べる日（前後の月の日も含めて、週の数 × 7 日）。
 * 週の数は、その月が収まる最小の数（4〜6）。
 */
export function monthGrid(date, weekStart = 0) {
  const first = new Date(date.getFullYear(), date.getMonth(), 1);
  const last = new Date(date.getFullYear(), date.getMonth() + 1, 0);
  const start = startOfWeek(first, weekStart);
  const days = Math.round((startOfWeek(last, weekStart).getTime() - start.getTime()) / 86400000) + 7;
  const weeks = [];
  for (let i = 0; i < days; i += 7) weeks.push(Array.from({ length: 7 }, (_, j) => addDays(start, i + j)));
  return weeks;
}

/** その年の何日目か（1 月 1 日が 1） */
export function dayOfYear(date) {
  const start = new Date(date.getFullYear(), 0, 1);
  return Math.round((startOfDay(date).getTime() - start.getTime()) / 86400000) + 1;
}

/** ISO 8601 の週番号（月曜始まり・その年の最初の木曜を含む週が第 1 週） */
export function isoWeek(date) {
  const d = startOfDay(date);
  const thursday = addDays(d, 3 - ((d.getDay() + 6) % 7));
  const firstThursday = new Date(thursday.getFullYear(), 0, 4);
  return 1 + Math.round((thursday.getTime() - startOfWeek(firstThursday, 1).getTime()) / (7 * 86400000));
}

/** その月の n 番目の月曜日（日にち） */
function nthMonday(year, month, n) {
  const firstDay = new Date(year, month - 1, 1).getDay();
  return 1 + ((8 - firstDay) % 7) + (n - 1) * 7;
}

/** 春分の日・秋分の日（1980〜2099 年に使える近似式） */
function equinox(year, base) {
  return Math.floor(base + 0.242194 * (year - 1980) - Math.floor((year - 1980) / 4));
}

/** @type {Map<number, Map<string, { ja: string, en: string }>>} */
const cache = new Map();

/**
 * その年の日本の祝日（「国民の祝日に関する法律」の 2020 年以降の決まり）。
 * 振替休日と国民の休日も含む。2019 年以前は、今の決まりを当てはめた目安。
 * @param {number} year
 * @returns {Map<string, { ja: string, en: string }>}  YYYY-MM-DD → 名前
 */
export function japaneseHolidays(year) {
  const cached = cache.get(year);
  if (cached) return cached;
  /** @type {Array<[number, number, keyof typeof NAMES]>} */
  const fixed = [
    [1, 1, "newYear"],
    [1, nthMonday(year, 1, 2), "comingOfAge"],
    [2, 11, "foundation"],
    [3, equinox(year, 20.8431), "vernal"],
    [4, 29, "showa"],
    [5, 3, "constitution"],
    [5, 4, "greenery"],
    [5, 5, "children"],
    [9, nthMonday(year, 9, 3), "respectAged"],
    [9, equinox(year, 23.2488), "autumnal"],
    [11, 3, "culture"],
    [11, 23, "labor"],
  ];
  if (year >= 2020) fixed.push([2, 23, "emperor"]);
  // 東京オリンピック・パラリンピックの年は、海の日・山の日・スポーツの日が移った
  if (year === 2020) fixed.push([7, 23, "marine"], [8, 10, "mountain"], [7, 24, "sports"]);
  else if (year === 2021) fixed.push([7, 22, "marine"], [8, 8, "mountain"], [7, 23, "sports"]);
  else fixed.push([7, nthMonday(year, 7, 3), "marine"], [8, 11, "mountain"], [10, nthMonday(year, 10, 2), "sports"]);

  /** @type {Map<string, { ja: string, en: string }>} */
  const holidays = new Map();
  for (const [month, day, key] of fixed) holidays.set(ymd(new Date(year, month - 1, day)), NAMES[key]);

  // 国民の休日：前の日と次の日が祝日で、その日が祝日でない日（日曜は除く）
  for (const key of [...holidays.keys()]) {
    const date = parseYmd(key);
    if (!date) continue;
    const next = addDays(date, 1);
    if (holidays.has(ymd(next)) || next.getDay() === 0) continue;
    if (holidays.has(ymd(addDays(date, 2))) && next.getFullYear() === year) holidays.set(ymd(next), NAMES.citizens);
  }
  // 振替休日：祝日が日曜なら、そのあとの最初の祝日でない日
  for (const key of [...holidays.keys()].sort()) {
    const date = parseYmd(key);
    if (!date || date.getDay() !== 0 || holidays.get(key) === NAMES.substitute) continue;
    let day = addDays(date, 1);
    while (holidays.has(ymd(day))) day = addDays(day, 1);
    if (day.getFullYear() === year) holidays.set(ymd(day), NAMES.substitute);
  }
  const sorted = new Map([...holidays.entries()].sort(([a], [b]) => (a < b ? -1 : 1)));
  cache.set(year, sorted);
  return sorted;
}

/** その日が祝日なら名前（言語に合わせる）、でなければ "" */
export function holidayName(date, language = "ja") {
  const name = japaneseHolidays(date.getFullYear()).get(ymd(date));
  if (!name) return "";
  return language === "ja" ? name.ja : name.en;
}
