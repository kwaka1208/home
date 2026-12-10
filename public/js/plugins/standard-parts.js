// @ts-check
/**
 * plugins/standard-parts.js — 「リンク集」の中に並べる標準のリンクパーツ
 *
 *   text     シンプルなテキストリンク（アイコンなし）
 *   card     説明文・バッジ付きのカードリンク
 *   param    入力欄つきリンク（入れた言葉を URL に埋め込んで開く。例：社内 Wiki の検索、チケット番号）
 *   heading  見出し
 *   divider  区切り線（文字を添えることもできる）
 *   yamato   荷物の追跡（ヤマト運輸）。送り状番号から荷物状況お問い合わせの URL を作る
 *
 * アイコン・ファビコン付きのクイックリンク（part を省略したリンク）は、app.js が描きます。
 * パーツの作り方は WIDGET.md の「リンクパーツを作る」を見てください。
 */
import { registerLinkPart } from "../widgets/link-parts.js";
import { t } from "../i18n.js";
import {
  formatTrackingNumber, normalizeRecent, parseTrackingNumbers, rememberNumbers, trackingCheckDigitOk, yamatoUrl,
} from "../yamato.js";

const isWebUrl = (value) => /^(https?:|mailto:|tel:)/i.test(String(value || "").trim());

/** リンク（a 要素）。設定に合わせて新しいタブで開く */
function anchor(ctx, url, className, ...children) {
  const newTab = ctx.settings.openInNewTab;
  const link = ctx.h("a", {
    class: className,
    href: ctx.safeUrl(url),
    target: newTab ? "_blank" : null,
    rel: newTab ? "noopener noreferrer" : "noreferrer",
  }, ...children);
  // 編集中はリンクを開かずに、パーツを編集する
  link.addEventListener("click", (event) => {
    if (ctx.editing) {
      event.preventDefault();
      ctx.edit();
    }
  });
  return link;
}

registerLinkPart({
  id: "text",
  name: () => t("part.text"),
  description: () => t("part.desc.text"),
  icon: "🔤",
  configSchema: [
    { name: "url", type: "url", label: () => t("part.field.url"), required: true },
    { name: "title", type: "text", label: () => t("part.field.title") },
  ],
  isValid: (part) => isWebUrl(part.url),
  url: (part) => part.url,
  title: (part) => part.title || part.url,
  searchText: (part) => `${part.title} ${part.url}`,
  render: (part, ctx) => anchor(ctx, part.url, "link link--text",
    ctx.h("span", { class: "link__text" }, ctx.h("span", { class: "link__title" }, part.title || ctx.hostname(part.url) || part.url))),
});

const BADGE_TONES = ["info", "success", "warning", "danger", "neutral"];

registerLinkPart({
  id: "card",
  name: () => t("part.card"),
  description: () => t("part.desc.card"),
  icon: "🗂️",
  fullRow: true,
  configSchema: [
    { name: "url", type: "url", label: () => t("part.field.url"), required: true },
    { name: "title", type: "text", label: () => t("part.field.title") },
    { name: "description", type: "textarea", rows: 2, label: () => t("part.field.description") },
    { name: "badge", type: "text", label: () => t("part.field.badge"), hint: () => t("part.field.badgeHint") },
    {
      name: "tone", type: "select", default: "info", label: () => t("part.field.tone"),
      options: BADGE_TONES.map((value) => ({ value, label: () => t(`tone.${value}`) })),
    },
  ],
  isValid: (part) => isWebUrl(part.url),
  url: (part) => part.url,
  title: (part) => part.title || part.url,
  searchText: (part) => `${part.title} ${part.url} ${part.description} ${part.badge}`,
  render: (part, ctx) => anchor(ctx, part.url, "link-card",
    ctx.h("span", { class: "link-card__head" },
      ctx.h("span", { class: "link-card__title" }, part.title || ctx.hostname(part.url) || part.url),
      part.badge ? ctx.h("span", { class: `badge badge--${part.tone}` }, part.badge) : null),
    part.description ? ctx.h("span", { class: "link-card__desc" }, part.description) : null,
    ctx.h("span", { class: "link-card__host" }, ctx.hostname(part.url))),
});

registerLinkPart({
  id: "param",
  name: () => t("part.param"),
  description: () => t("part.desc.param"),
  icon: "⌨️",
  fullRow: true,
  configSchema: [
    { name: "title", type: "text", label: () => t("part.field.title") },
    {
      name: "template", type: "text", required: true, label: () => t("part.field.template"),
      placeholder: "https://example.com/search?q={q}", hint: () => t("part.field.templateHint"),
    },
    { name: "placeholder", type: "text", label: () => t("part.field.placeholder") },
    { name: "button", type: "text", label: () => t("part.field.button") },
  ],
  isValid: (part) => isWebUrl(part.template),
  title: (part) => part.title || part.template,
  searchText: (part) => `${part.title} ${part.template}`,
  render: (part, ctx) => {
    const input = ctx.h("input", {
      class: "input", type: "text", autocomplete: "off",
      placeholder: part.placeholder || "", "aria-label": part.title || t("part.param"),
    });
    const form = ctx.h("form", { class: "link-param" },
      part.title ? ctx.h("span", { class: "link-param__title" }, part.title) : null,
      ctx.h("span", { class: "link-param__row" },
        input,
        ctx.h("button", { type: "submit", class: "button" }, part.button || t("part.open"))));
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      if (ctx.editing) { ctx.edit(); return; }
      const value = input.value.trim();
      if (!value) { input.focus(); return; }
      ctx.openUrl(fillTemplate(part.template, value));
    });
    return form;
  },
});

/** {q}（または %s）を、入れた言葉（URL 用に変換したもの）に置き換える。どちらもなければ末尾に足す */
export function fillTemplate(template, value) {
  const encoded = encodeURIComponent(value);
  if (/\{q\}|%s/.test(template)) return template.replace(/\{q\}|%s/g, encoded);
  return template + encoded;
}

registerLinkPart({
  id: "heading",
  name: () => t("part.heading"),
  description: () => t("part.desc.heading"),
  icon: "🔠",
  fullRow: true,
  configSchema: [{ name: "text", type: "text", required: true, label: () => t("part.field.text") }],
  isValid: (part) => Boolean(part.text),
  title: (part) => part.text,
  searchText: (part) => part.text,
  render: (part, ctx) => ctx.h("h3", { class: "link-heading" }, part.text),
});

registerLinkPart({
  id: "divider",
  name: () => t("part.divider"),
  description: () => t("part.desc.divider"),
  icon: "➖",
  fullRow: true,
  configSchema: [{ name: "label", type: "text", label: () => t("part.field.label") }],
  title: (part) => part.label || t("part.divider"),
  searchText: (part) => part.label,
  render: (part, ctx) => ctx.h("div", { class: "link-divider", role: "separator" },
    part.label ? ctx.h("span", { class: "link-divider__label" }, part.label) : null),
});

/* ------------------------------------------------------------------ */
/* 荷物の追跡（ヤマト運輸）                                             */
/* ------------------------------------------------------------------ */
/*
 * 以前は独立したウィジェット（type: "yamato"）だったものを、リンク集の中に置けるパーツにしました。
 * 古いウィジェットは、読み込むときに「このパーツを 1 つ入れたリンク集」に自動で置き換わります
 * （js/widgets/link-parts.js の migrateYamatoWidget）。
 * 番号は 1 回に 10 件まで（空白・カンマ・改行で区切る）。最近調べた番号は 10 件まで残す（保存データに入る）。
 */
registerLinkPart({
  id: "yamato",
  name: () => t("part.yamato"),
  description: () => t("part.desc.yamato"),
  icon: "📦",
  fullRow: true,
  defaultConfig: { recent: [] },
  normalize: (part) => { part.recent = normalizeRecent(part.recent); },
  title: () => t("part.yamato"),
  searchText: (part) => `${t("part.yamato")} ${(part.recent || []).map((r) => r.number).join(" ")}`,
  render: (part, ctx) => renderYamato(part, ctx),
});

function renderYamato(part, ctx) {
  const { h } = ctx;
  const newTab = ctx.settings.openInNewTab;
  const input = h("input", {
    class: "input", name: "tracking", inputmode: "numeric", autocomplete: "off",
    placeholder: t("yamato.placeholder"), "aria-label": t("yamato.label"),
  });
  const note = h("p", { class: "yamato__note", "aria-live": "polite" });
  const urls = h("ul", { class: "yamato__urls" });
  const urlRow = (number) => h("li", { class: "yamato__url-row" },
    h("a", { class: "yamato__url", href: yamatoUrl(number), target: newTab ? "_blank" : null, rel: "noopener noreferrer", title: yamatoUrl(number) },
      yamatoUrl(number)),
    h("button", { type: "button", class: "button button--small", onclick: () => ctx.copyText(yamatoUrl(number)) }, t("yamato.copy")));

  /** 入力を見て、作った URL とお知らせを出す */
  const check = () => {
    const { valid, invalid } = parseTrackingNumbers(input.value);
    const messages = [];
    if (input.value.trim() && !valid.length) messages.push(t("yamato.invalid"));
    if (invalid.length && valid.length) messages.push(t("yamato.skipped", { n: invalid.length }));
    const suspicious = valid.filter((n) => !trackingCheckDigitOk(n));
    if (suspicious.length) messages.push(t("yamato.checkDigit", { numbers: suspicious.map(formatTrackingNumber).join(", ") }));
    note.textContent = messages.join(" ");
    note.hidden = !messages.length;
    urls.replaceChildren(...valid.map(urlRow));
    urls.hidden = !valid.length;
    return valid;
  };
  input.addEventListener("input", check);
  check();

  const recentList = h("ul", { class: "yamato__recent", "aria-label": t("yamato.recent") });
  const renderRecent = () => {
    recentList.replaceChildren(...(part.recent || []).map((r) => h("li", { class: "yamato__recent-item" },
      h("a", {
        class: "yamato__recent-open", href: yamatoUrl(r.number), target: newTab ? "_blank" : null,
        rel: "noopener noreferrer", title: t("yamato.track"),
      }, formatTrackingNumber(r.number)),
      h("span", { class: "yamato__recent-tools" },
        h("button", {
          type: "button", class: "button button--small button--ghost", title: t("yamato.copy"), "aria-label": t("yamato.copy"),
          onclick: () => ctx.copyText(yamatoUrl(r.number)),
        }, "⧉"),
        h("button", {
          type: "button", class: "button button--small button--ghost", title: t("yamato.remove"), "aria-label": t("yamato.remove"),
          onclick: () => {
            part.recent = part.recent.filter((x) => x.number !== r.number);
            ctx.saveQuietly();
            renderRecent();
          },
        }, "×")),
    )));
    recentList.hidden = !recentList.children.length;
  };
  renderRecent();

  const form = h("form", { class: "yamato__form" },
    input,
    h("button", { class: "button button--primary", type: "submit" }, t("yamato.track")));
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const numbers = check();
    if (!numbers.length) return;
    // 1 回のクリックで開けるのは 1 件だけ（ブラウザがポップアップとして止めるため）。2 件目からは下の URL から開く
    ctx.openUrl(yamatoUrl(numbers[0]));
    part.recent = rememberNumbers(part.recent, numbers);
    ctx.saveQuietly();
    renderRecent();
    if (numbers.length === 1) { input.value = ""; check(); }
  });

  return h("div", { class: "yamato" },
    h("span", { class: "yamato__title" }, "📦 ", t("part.yamato")),
    form, note, urls, recentList);
}
