// @ts-check
/**
 * addon-api.js — アドオン（自作ウィジェット・自作のリンクパーツ）を登録するための窓口
 *
 * アドオンのファイルから、次のどれかを呼びます。書き方は WIDGET.md を見てください。
 *
 *   import { registerWidgetPlugin } from "../js/addon-api.js";   // ウィジェット（マニフェストで登録）
 *   import { registerLinkPart } from "../js/addon-api.js";       // リンク集の中に置くパーツ
 *   import { registerWidget } from "../js/addon-api.js";         // 以前の書き方（そのまま使えます）
 *
 * どれで登録しても、js/widgets/registry.js のレジストリに入り、組み込みのウィジェットと同じように使えます。
 */
import { FIELD_TYPES, ROWS, SIZES, registerWidgetPlugin } from "./widgets/registry.js";

export { registerWidgetPlugin, FIELD_TYPES };
export { registerLinkPart } from "./widgets/link-parts.js";

/**
 * 以前の書き方（registerWidget）で登録する。マニフェストに直して registerWidgetPlugin() に渡す。
 * 以前の定義の項目（WIDGET.md「以前の書き方」）：
 *   type, name, render（必須）／ description, icon, category, fields（= configSchema）,
 *   defaultRows（1〜4 段）, minSize（{ size: "s"〜"xl", rows }）, fixedRows（高さを固定する段数）, init, normalize, css
 *
 * @param {any} def
 */
export function registerWidget(def) {
  if (!def || typeof def !== "object") throw new Error("registerWidget：定義（オブジェクト）を渡してください");
  /** @type {readonly any[]} */
  const sizes = SIZES;
  /** @type {readonly any[]} */
  const rowsList = ROWS;
  const minSize = sizes.indexOf(def.minSize?.size);
  const minRows = rowsList.includes(def.minSize?.rows) ? def.minSize.rows : 1;
  const rows = rowsList.includes(def.fixedRows) ? [def.fixedRows] : ROWS.filter((r) => r >= minRows);
  return registerWidgetPlugin({
    id: def.type,
    name: def.name,
    description: def.description,
    icon: def.icon,
    category: def.category,
    render: def.render,
    configSchema: Array.isArray(def.fields) ? def.fields : [],
    defaultSize: rowsList.includes(def.defaultRows) ? { rows: def.defaultRows } : undefined,
    supportedSizes: { sizes: minSize > 0 ? SIZES.slice(minSize) : [...SIZES], rows },
    init: def.init,
    normalize: def.normalize,
    css: def.css,
  }, { source: "addon" });
}
