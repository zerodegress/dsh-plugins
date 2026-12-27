window.__ModuleLoader__.load({
  id: "@zerodegress/dsh-sectary",
  factory(require) {
    var module = { exports: {} }
    var exports = module.exports
"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// packages/sectary/client/index.tsx
var index_exports = {};
__export(index_exports, {
  SectaryIcon: () => SectaryIcon,
  SectaryPage: () => SectaryPage,
  apply: () => apply,
  inject: () => inject
});
module.exports = __toCommonJS(index_exports);

// packages/sectary/src/shared.ts
var SECTARY_ID = "sectary";
var SECTARY_RPC_CHANNEL = "/sectary";

// packages/sectary/client/locales.ts
var NS = "sectary";
var en = {
  "app.title": "Sectary",
  "nav.conversation": "Conversation",
  "nav.tasks": "Tasks",
  "nav.schedules": "Schedules",
  "nav.soul": "SOUL",
  "nav.api": "API",
  "state.loading": "Loading…",
  "state.placeholder": "Sectary is starting."
};
var zh = {
  "app.title": "Sectary",
  "nav.conversation": "对话",
  "nav.tasks": "任务",
  "nav.schedules": "计划",
  "nav.soul": "SOUL",
  "nav.api": "API",
  "state.loading": "加载中…",
  "state.placeholder": "Sectary 正在启动。"
};

// packages/sectary/client/index.tsx
var import_jsx_runtime = require("react/jsx-runtime");
var inject = ["slots", "locale", "connection", "uiWorkspace"];
function SectaryIcon({ size = 18 }) {
  return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(
    "svg",
    {
      width: size,
      height: size,
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: "currentColor",
      strokeWidth: "1.6",
      strokeLinecap: "round",
      strokeLinejoin: "round",
      "aria-hidden": "true",
      focusable: "false",
      style: { display: "block" },
      children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", { d: "M5 5.5A2.5 2.5 0 0 1 7.5 3H18a2 2 0 0 1 2 2v13a3 3 0 0 1-3 3H7.5A2.5 2.5 0 0 1 5 18.5v-13Z" }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", { d: "M8.5 7.5h7M8.5 11h7M8.5 14.5h4.5" })
      ]
    }
  );
}
function SectaryPage({ t }) {
  return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("section", { className: "sectary-root", "aria-label": t("app.title"), children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { children: t("state.placeholder") }) });
}
function apply(ctx) {
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), "sectary: dictionaries");
  const t = ctx.locale.bind(NS);
  const bridge = {
    rpcCall: (operation, payload, signal) => ctx.connection.rpc.call(SECTARY_RPC_CHANNEL, operation, payload, signal),
    openWorkerSession: (sessionId) => ctx.uiWorkspace.openSession(sessionId),
    getConnectionState: () => ctx.connection.state.getSnapshot(),
    subscribeConnectionState: (listener) => ctx.connection.state.subscribe(listener)
  };
  ctx.effect(() => ctx.slots.inject("main", () => ctx.slots.register({
    name: "main",
    key: SECTARY_ID,
    locale: NS,
    inject: () => ({ bridge })
  }, SectaryPage)), "sectary: main panel");
  ctx.effect(() => ctx.slots.inject("sidebar.panellist", () => ctx.slots.register({
    name: "sidebar.panellist",
    id: SECTARY_ID,
    order: 20,
    locale: NS,
    label: () => t("app.title")
  }, SectaryIcon)), "sectary: sidebar entry");
}

    return module.exports
  },
  meta: () => ({
    stylesheets: {
      'client/styles.css': { text: () => ".sectary-root {\n  padding: 24px;\n  color: var(--dsw-alias-label-primary, CanvasText);\n  background: var(--dsw-alias-bg-base, Canvas);\n}\n" },
    },
  }),
})
