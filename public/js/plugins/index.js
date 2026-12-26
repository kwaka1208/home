// @ts-check
/**
 * plugins/index.js — 標準プラグイン（チーム向けのウィジェットと、リンク集のパーツ）
 *
 * ここで import したファイルが、registerWidgetPlugin() / registerLinkPart() で登録されます。
 * 自分で作るウィジェットは、public/addons/ に置いて public/addons/index.js から読み込んでください（WIDGET.md）。
 */
import "./standard-parts.js";
import "./announcement.js";
import "./status.js";
import "./datebook.js";
