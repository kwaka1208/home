// @ts-check
/**
 * plugins/datebook.js — カレンダー（標準プラグイン）
 *
 * 日めくり・週間・月間を切り替えて見るカレンダー。ログインは要らない（Google カレンダーの予定は「Google カレンダー」ウィジェット）。
 * 日曜と祝日は赤、土曜は青で示し、祝日は名前も出す（色だけに頼らない）。
 * 「前へ」「次へ」で動かした日付は保存せず、描き直すと今日に戻る。表示のしかたは保存する。
 */
import { registerWidgetPlugin } from "../widgets/registry.js";
import { t } from "../i18n.js";
import {
  CALENDAR_VIEWS, addDays, addMonths, dayOfYear, holidayName, isoWeek, monthGrid, sameDay, startOfDay, weekDays, ymd,
} from "../calendar-days.js";

/** ウィジェットごとの、今見ている日付と表示（保存しない） @type {Map<string, { cursor: Date, view?: string }>} */
const viewState = new Map();

function stateOf(widget) {
  let state = viewState.get(widget.id);
  if (!state) {
    state = { cursor: startOfDay(new Date()) };
    viewState.set(widget.id, state);
  }
  return state;
}

function currentView(widget) {
  const view = stateOf(widget).view || widget.view;
  return CALENDAR_VIEWS.includes(view) ? view : "month";
}

/** 表示を変える。変えてよい人は保存し、チームで固定されたウィジェットでは見ている間だけ変える */
function setView(widget, api, view) {
  if (api.canEdit) {
    widget.view = view;
    stateOf(widget).view = undefined;
    api.saveQuietly();
  } else {
    stateOf(widget).view = view;
  }
  api.refresh();
}

function moveCursor(widget, api, step) {
  const state = stateOf(widget);
  const view = currentView(widget);
  state.cursor = view === "month" ? addMonths(state.cursor, step) : addDays(state.cursor, view === "week" ? 7 * step : step);
  api.refresh();
}

function showDay(widget, api, date) {
  stateOf(widget).cursor = startOfDay(date);
  setView(widget, api, "day");
}

/** 日付の種類（日曜・土曜・祝日・今日・ほかの月）を class にする */
function dayClasses(date, { today, holiday, outside }) {
  return [
    "cal-date",
    date.getDay() === 0 || holiday ? "cal-date--holiday" : date.getDay() === 6 ? "cal-date--sat" : "",
    sameDay(date, today) ? "cal-date--today" : "",
    outside ? "cal-date--outside" : "",
  ].filter(Boolean).join(" ");
}

function fullDate(api, date, holiday) {
  const text = date.toLocaleDateString(api.locale, { year: "numeric", month: "long", day: "numeric", weekday: "long" });
  if (!holiday) return text;
  return api.language === "ja" ? `${text}（${holiday}）` : `${text} (${holiday})`;
}

function title(api, view, cursor, weekStart) {
  if (view === "week") {
    const days = weekDays(cursor, weekStart);
    const [a, b] = [days[0], days[6]];
    if (api.language === "ja") {
      // 日本語の formatRange は「2026/12/20～2026/12/26」になるので、自分で組み立てる
      const end = a.getFullYear() !== b.getFullYear() ? `${b.getFullYear()}年${b.getMonth() + 1}月`
        : a.getMonth() !== b.getMonth() ? `${b.getMonth() + 1}月` : "";
      return `${a.getFullYear()}年${a.getMonth() + 1}月${a.getDate()}日〜${end}${b.getDate()}日`;
    }
    return new Intl.DateTimeFormat(api.locale, { year: "numeric", month: "long", day: "numeric" }).formatRange(a, b);
  }
  return cursor.toLocaleDateString(api.locale, { year: "numeric", month: "long" });
}

function includesToday(view, cursor, today, weekStart) {
  if (view === "day") return sameDay(cursor, today);
  if (view === "week") return weekDays(cursor, weekStart).some((d) => sameDay(d, today));
  return cursor.getFullYear() === today.getFullYear() && cursor.getMonth() === today.getMonth();
}

function renderDay(api, cursor, today, holidays) {
  const { h } = api;
  const holiday = holidays ? holidayName(cursor, api.language) : "";
  return h("div", { class: `cal-day ${dayClasses(cursor, { today, holiday, outside: false })}` },
    h("span", { class: "cal-day__number" }, String(cursor.getDate())),
    h("span", { class: "cal-day__weekday" }, cursor.toLocaleDateString(api.locale, { weekday: "long" })),
    holiday ? h("span", { class: "cal-day__holiday" }, holiday) : null,
    h("span", { class: "cal-day__meta" }, t("datebook.dayMeta", {
      year: cursor.getFullYear(), day: dayOfYear(cursor), week: isoWeek(cursor),
    })));
}

function renderWeek(widget, api, cursor, today, holidays, weekStart) {
  const { h } = api;
  return h("ol", { class: "cal-week" }, ...weekDays(cursor, weekStart).map((date) => {
    const holiday = holidays ? holidayName(date, api.language) : "";
    return h("li", { class: "cal-week__item" },
      h("button", {
        type: "button",
        class: `cal-week__day ${dayClasses(date, { today, holiday, outside: false })}`,
        "aria-label": fullDate(api, date, holiday),
        "aria-current": sameDay(date, today) ? "date" : null,
        onclick: () => showDay(widget, api, date),
      },
      h("span", { class: "cal-week__weekday" }, date.toLocaleDateString(api.locale, { weekday: "short" })),
      h("span", { class: "cal-date__number" }, String(date.getDate())),
      holiday ? h("span", { class: "cal-week__holiday" }, holiday) : null));
  }));
}

function renderMonth(widget, api, cursor, today, holidays, weekStart) {
  const { h } = api;
  const weeks = monthGrid(cursor, weekStart);
  const head = h("div", { class: "cal-month__row cal-month__head", "aria-hidden": "true" },
    ...weeks[0].map((date) => h("span", {
      class: `cal-month__weekday${date.getDay() === 0 ? " cal-date--holiday" : date.getDay() === 6 ? " cal-date--sat" : ""}`,
    }, date.toLocaleDateString(api.locale, { weekday: "narrow" }))));
  const rows = weeks.map((week) => h("div", { class: "cal-month__row" }, ...week.map((date) => {
    const holiday = holidays ? holidayName(date, api.language) : "";
    const outside = date.getMonth() !== cursor.getMonth();
    return h("button", {
      type: "button",
      class: `cal-month__day ${dayClasses(date, { today, holiday, outside })}`,
      title: holiday || null,
      "aria-label": fullDate(api, date, holiday),
      "aria-current": sameDay(date, today) ? "date" : null,
      onclick: () => showDay(widget, api, date),
    },
    h("span", { class: "cal-date__number" }, String(date.getDate())),
    holiday ? h("span", { class: "cal-month__holiday" }, holiday) : null);
  })));
  return h("div", { class: "cal-month" }, head, ...rows);
}

registerWidgetPlugin({
  id: "datebook",
  name: () => t("widget.datebook"),
  description: () => t("picker.desc.datebook"),
  icon: "🗓️",
  category: "time",
  defaultSize: { size: "s", rows: 3 },
  supportedSizes: { rows: [2, 3, 4] },
  configSchema: [
    {
      name: "view", type: "select", default: "month", label: () => t("datebook.view"),
      options: CALENDAR_VIEWS.map((value) => ({ value, label: () => t(`datebook.view.${value}`) })),
    },
    {
      name: "weekStart", type: "select", default: "0", label: () => t("datebook.weekStart"),
      options: [{ value: "0", label: () => t("datebook.weekStart.sun") }, { value: "1", label: () => t("datebook.weekStart.mon") }],
    },
    { name: "showHolidays", type: "checkbox", default: true, label: () => t("datebook.showHolidays") },
  ],
  render: (widget, api) => {
    const { h } = api;
    const today = startOfDay(new Date());
    const { cursor } = stateOf(widget);
    const view = currentView(widget);
    const weekStart = widget.weekStart === "1" ? 1 : 0;
    const holidays = widget.showHolidays !== false;

    const bar = h("div", { class: "cal__bar" },
      h("div", { class: "cal__nav" },
        h("button", {
          type: "button", class: "button button--small button--ghost", title: t("datebook.prev"),
          "aria-label": t("datebook.prev"), onclick: () => moveCursor(widget, api, -1),
        }, "‹"),
        h("h3", { class: "cal__title", "aria-live": "polite" }, title(api, view, cursor, weekStart)),
        h("button", {
          type: "button", class: "button button--small button--ghost", title: t("datebook.next"),
          "aria-label": t("datebook.next"), onclick: () => moveCursor(widget, api, 1),
        }, "›"),
        includesToday(view, cursor, today, weekStart) ? null : h("button", {
          type: "button", class: "button button--small cal__today",
          onclick: () => { stateOf(widget).cursor = today; api.refresh(); },
        }, t("datebook.today"))),
      h("div", { class: "cal__views", role: "group", "aria-label": t("datebook.view") },
        ...CALENDAR_VIEWS.map((value) => h("button", {
          type: "button",
          class: "cal__view",
          "aria-pressed": value === view ? "true" : "false",
          "aria-label": t(`datebook.view.${value}`),
          title: t(`datebook.view.${value}`),
          onclick: () => setView(widget, api, value),
        }, t(`datebook.viewShort.${value}`)))));

    const body = view === "day" ? renderDay(api, cursor, today, holidays)
      : view === "week" ? renderWeek(widget, api, cursor, today, holidays, weekStart)
        : renderMonth(widget, api, cursor, today, holidays, weekStart);
    const root = h("div", { class: `cal cal--${view}` }, bar, body);

    // 日付が変わったら、今日の印を付け直す
    let shownToday = ymd(today);
    api.every(60_000, () => {
      const now = ymd(new Date());
      if (now === shownToday) return;
      const state = stateOf(widget);
      if (ymd(state.cursor) === shownToday) state.cursor = startOfDay(new Date());
      shownToday = now;
      api.refresh();
    });
    return root;
  },
});
