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

// client/index.tsx
var index_exports = {};
__export(index_exports, {
  SectaryIcon: () => SectaryIcon,
  SectaryPage: () => SectaryPage,
  apply: () => apply,
  inject: () => inject
});
module.exports = __toCommonJS(index_exports);
var import_react4 = require("react");

// src/shared.ts
var SECTARY_ID = "sectary";
var SECTARY_RPC_CHANNEL = "/sectary";
var SECTARY_API_BASE = "/sectary/api/v1";
var SECTARY_SOUL_MAX_BYTES = 65536;
var SECTARY_ERROR_CODES = {
  coreUnavailable: "sectary/core-unavailable",
  invalidInput: "sectary/invalid-input",
  notFound: "sectary/not-found",
  scheduleConflict: "sectary/schedule-conflict",
  scheduleNotFound: "sectary/schedule-not-found",
  forbidden: "sectary/forbidden",
  unavailable: "sectary/unavailable",
  internal: "sectary/internal"
};

// client/conversation.tsx
var import_react = require("react");

// client/common.tsx
var RpcCallError = class extends Error {
  code;
  constructor(code, message) {
    super(message);
    this.name = "RpcCallError";
    this.code = code;
  }
};
var CODE_KEYS = {
  [SECTARY_ERROR_CODES.coreUnavailable]: "error.coreUnavailable",
  [SECTARY_ERROR_CODES.invalidInput]: "error.invalidInput",
  [SECTARY_ERROR_CODES.notFound]: "error.notFound",
  [SECTARY_ERROR_CODES.scheduleConflict]: "error.scheduleConflict",
  [SECTARY_ERROR_CODES.scheduleNotFound]: "error.scheduleNotFound",
  [SECTARY_ERROR_CODES.forbidden]: "error.forbidden",
  [SECTARY_ERROR_CODES.unavailable]: "error.unavailable",
  [SECTARY_ERROR_CODES.internal]: "error.internal"
};
function isAbort(error) {
  return typeof error === "object" && error !== null && error.name === "AbortError";
}
function errorText(error, t) {
  if (isAbort(error)) return "";
  const code = typeof error === "object" && error !== null ? error.code : void 0;
  const message = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  const key = typeof code === "string" ? CODE_KEYS[code] : void 0;
  if (key !== void 0) return message ? `${t(key)} — ${message}` : t(key);
  return message || t("error.transport");
}
function formatTime(value) {
  if (value === void 0 || value === "") return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString();
}
function requestId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return `req-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

// client/conversation.tsx
var import_jsx_runtime = require("react/jsx-runtime");
function initialDrafts(item) {
  const drafts = {};
  for (const question of item.questions ?? []) drafts[question.id] = { selected: [], custom: "" };
  return drafts;
}
function InteractionCard({ item, call, t, onResolved, onRefresh }) {
  const [drafts, setDrafts] = (0, import_react.useState)(() => initialDrafts(item));
  const [busy, setBusy] = (0, import_react.useState)(false);
  const [error, setError] = (0, import_react.useState)("");
  const answer = async (response) => {
    setBusy(true);
    setError("");
    try {
      const result = await call("conversation.answerInteraction", { interactionId: item.id, response });
      if (!result.ok) {
        setError(t("interactions.stale"));
        onRefresh();
        return;
      }
      onResolved(item.id);
      onRefresh();
    } catch (err) {
      const text = errorText(err, t);
      if (text) setError(text);
    } finally {
      setBusy(false);
    }
  };
  const toggle = (question, label) => {
    setDrafts((prev) => {
      const current = prev[question.id] ?? { selected: [], custom: "" };
      const selected = question.multiSelect === true ? current.selected.includes(label) ? current.selected.filter((value) => value !== label) : [...current.selected, label] : [label];
      return { ...prev, [question.id]: { ...current, selected } };
    });
  };
  const setCustom = (id, custom) => {
    setDrafts((prev) => ({ ...prev, [id]: { selected: prev[id]?.selected ?? [], custom } }));
  };
  const submitQuestions = async () => {
    const questions = item.questions ?? [];
    const answers = [];
    for (const question of questions) {
      const draft = drafts[question.id] ?? { selected: [], custom: "" };
      const custom = draft.custom.trim();
      if (draft.selected.length === 0 && custom === "") {
        setError(t("interactions.required"));
        return;
      }
      answers.push({ id: question.id, selected: [...draft.selected], ...custom === "" ? {} : { custom } });
    }
    await answer({ answers });
  };
  const isApproval = item.kind === "approval";
  return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("article", { className: `sectary-card sectary-interaction sectary-interaction-${item.kind}`, "data-interaction": item.id, children: [
    /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("header", { className: "sectary-interaction-head", children: [
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "sectary-tag", children: isApproval ? t("interactions.approval") : t("interactions.question") }),
      item.toolName !== void 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { className: "sectary-muted", children: [
        t("interactions.tool"),
        ": ",
        item.toolName
      ] })
    ] }),
    item.title !== void 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("h3", { className: "sectary-interaction-title", children: item.title }),
    item.reason !== void 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", { className: "sectary-interaction-text", children: [
      /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { className: "sectary-muted", children: [
        t("interactions.reason"),
        ": "
      ] }),
      item.reason
    ] }),
    item.detail !== void 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", { className: "sectary-interaction-text", children: [
      /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { className: "sectary-muted", children: [
        t("interactions.detail"),
        ": "
      ] }),
      item.detail
    ] }),
    !isApproval && (item.questions ?? []).map((question) => {
      const draft = drafts[question.id] ?? { selected: [], custom: "" };
      const options = question.options ?? [];
      return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "sectary-question", children: [
        question.header !== void 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "sectary-question-header", children: question.header }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "sectary-question-text", children: question.question }),
        options.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "sectary-options", role: "group", children: [
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "sectary-muted sectary-small", children: question.multiSelect === true ? t("interactions.selectManyHint") : t("interactions.selectHint") }),
          options.map((option) => {
            const active = draft.selected.includes(option.label);
            return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(
              "button",
              {
                type: "button",
                className: `sectary-option${active ? " is-active" : ""}`,
                "aria-pressed": active,
                onClick: () => toggle(question, option.label),
                disabled: busy,
                children: [
                  /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "sectary-option-mark", "aria-hidden": "true", children: active ? "✓" : "" }),
                  /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { children: [
                    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "sectary-option-label", children: option.label }),
                    option.description !== void 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "sectary-option-desc", children: option.description })
                  ] })
                ]
              },
              option.label
            );
          })
        ] }),
        question.allowCustom !== false && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
          "input",
          {
            type: "text",
            className: "sectary-input",
            value: draft.custom,
            disabled: busy,
            placeholder: t("interactions.customPlaceholder"),
            "aria-label": t("interactions.customPlaceholder"),
            onChange: (event) => setCustom(question.id, event.target.value)
          }
        )
      ] }, question.id);
    }),
    error !== "" && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { className: "sectary-error", role: "alert", children: error }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "sectary-actions", children: isApproval ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", { type: "button", className: "sectary-btn sectary-btn-primary", disabled: busy, onClick: () => void answer({ decision: "allow" }), children: t("interactions.allow") }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", { type: "button", className: "sectary-btn sectary-btn-danger", disabled: busy, onClick: () => void answer({ decision: "reject" }), children: t("interactions.reject") })
    ] }) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", { type: "button", className: "sectary-btn sectary-btn-primary", disabled: busy, onClick: () => void submitQuestions(), children: busy ? t("interactions.submitting") : t("interactions.submit") }) })
  ] });
}
function InteractionsPanel({ interactions, call, t, onResolved, onRefresh, embedded = false }) {
  if (interactions.length === 0) {
    if (embedded) return null;
    return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "sectary-empty", children: [
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", { className: "sectary-empty-title", children: t("interactions.title") }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { className: "sectary-muted", children: t("interactions.none") })
    ] });
  }
  return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", { className: embedded ? "sectary-interactions-inline" : "sectary-interactions", "aria-label": t("interactions.title"), children: [
    /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "sectary-section-head", children: [
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", { className: "sectary-section-title", children: t("interactions.title") }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "sectary-count", children: interactions.length })
    ] }),
    interactions.map((item) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)(InteractionCard, { item, call, t, onResolved, onRefresh }, item.id))
  ] });
}
function mergeMessages(older, newer) {
  const seen = /* @__PURE__ */ new Set();
  const result = [];
  for (const message of [...older, ...newer]) {
    const key = message.seq !== void 0 ? `seq:${message.seq}:${message.id}` : `id:${message.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(message);
  }
  return result;
}
function ConversationPanel(props) {
  const { call, t, online, available, revision, stream, onStreamClear, onRefresh, interactions, onInteractionResolved, onInteractionRefresh } = props;
  const [messages, setMessages] = (0, import_react.useState)([]);
  const [running, setRunning] = (0, import_react.useState)(false);
  const [truncated, setTruncated] = (0, import_react.useState)(false);
  const [nextBefore, setNextBefore] = (0, import_react.useState)(void 0);
  const [loading, setLoading] = (0, import_react.useState)(true);
  const [olderBusy, setOlderBusy] = (0, import_react.useState)(false);
  const [draft, setDraft] = (0, import_react.useState)("");
  const [mode, setMode] = (0, import_react.useState)("followup");
  const [sending, setSending] = (0, import_react.useState)(false);
  const [cancelling, setCancelling] = (0, import_react.useState)(false);
  const [error, setError] = (0, import_react.useState)("");
  const scroller = (0, import_react.useRef)(null);
  (0, import_react.useEffect)(() => {
    if (!online || !available) {
      setLoading(false);
      if (!available) {
        setMessages([]);
        setRunning(false);
        setNextBefore(void 0);
        setTruncated(false);
      }
      return;
    }
    const abort = new AbortController();
    setLoading(true);
    setError("");
    call("conversation.history", { limit: 100 }, abort.signal).then((result) => {
      if (abort.signal.aborted) return;
      setMessages(result.messages);
      setRunning(result.running);
      setTruncated(result.truncated);
      setNextBefore(result.nextBefore);
      setLoading(false);
      if (!result.running) onStreamClear();
    }).catch((err) => {
      if (abort.signal.aborted || isAbort(err)) return;
      setLoading(false);
      setError(errorText(err, t));
    });
    return () => abort.abort();
  }, [online, available, revision, call, t, onStreamClear]);
  (0, import_react.useEffect)(() => {
    const node = scroller.current;
    if (node !== null) node.scrollTop = node.scrollHeight;
  }, [messages, stream?.text]);
  const loadOlder = async () => {
    if (nextBefore === void 0 || !online || olderBusy) return;
    setOlderBusy(true);
    setError("");
    try {
      const older = await call("conversation.history", { limit: 100, before: nextBefore });
      setMessages((prev) => mergeMessages(older.messages, prev));
      setTruncated(older.truncated);
      setNextBefore(older.nextBefore);
    } catch (err) {
      const text = errorText(err, t);
      if (text) setError(text);
    } finally {
      setOlderBusy(false);
    }
  };
  const send = async () => {
    const text = draft.trim();
    if (text === "" || sending) return;
    if (!online) {
      setError(t("conv.offlineHint"));
      return;
    }
    if (!available) {
      setError(t("conv.coreUnavailableHint"));
      return;
    }
    setSending(true);
    setError("");
    try {
      await call("conversation.send", { text, requestId: requestId(), mode });
      setDraft("");
      setRunning(true);
      onStreamClear();
      onRefresh();
    } catch (err) {
      const textError = errorText(err, t);
      if (textError) setError(textError);
    } finally {
      setSending(false);
    }
  };
  const cancel = async () => {
    if (cancelling) return;
    setCancelling(true);
    setError("");
    try {
      await call("conversation.cancel", {});
      onRefresh();
    } catch (err) {
      const text = errorText(err, t);
      if (text) setError(text);
    } finally {
      setCancelling(false);
    }
  };
  const onKeyDown = (event) => {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void send();
    }
  };
  const onSubmit = (event) => {
    event.preventDefault();
    void send();
  };
  const ready = online && available;
  return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "sectary-conversation", children: [
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)(InteractionsPanel, { embedded: true, interactions, call, t, onResolved: onInteractionResolved, onRefresh: onInteractionRefresh }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "sectary-messages", ref: scroller, role: "log", "aria-live": "polite", "aria-label": t("nav.conversation"), children: [
      truncated && nextBefore !== void 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", { type: "button", className: "sectary-btn sectary-btn-ghost sectary-load-older", disabled: olderBusy, onClick: () => void loadOlder(), children: olderBusy ? t("conv.loadingOlder") : t("conv.loadOlder") }),
      !online && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { className: "sectary-hint", children: t("conv.offlineHint") }),
      online && !available && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { className: "sectary-hint", children: t("conv.coreUnavailableHint") }),
      loading && messages.length === 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { className: "sectary-hint", children: t("state.loading") }),
      !loading && ready && messages.length === 0 && !stream && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "sectary-empty sectary-conversation-empty", children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", { className: "sectary-empty-title", children: t("conv.emptyTitle") }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { className: "sectary-muted", children: t("conv.emptyHint") })
      ] }),
      messages.map((message) => {
        const roleLabel = message.role === "user" ? t("conv.you") : message.role === "assistant" ? t("conv.assistant") : t("conv.tool");
        return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("article", { className: `sectary-msg sectary-msg-${message.role}${message.state === "error" ? " is-error" : ""}`, children: [
          /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("header", { className: "sectary-msg-head", children: [
            /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "sectary-msg-role", children: roleLabel }),
            message.role === "tool" && message.toolName !== void 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "sectary-msg-toolname", children: message.toolName }),
            message.role === "tool" && message.toolStatus !== void 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: `sectary-tool-status is-${message.toolStatus}`, children: t(`conv.toolStatus.${message.toolStatus}`) }),
            /* @__PURE__ */ (0, import_jsx_runtime.jsx)("time", { className: "sectary-msg-time", children: formatTime(message.time) })
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "sectary-msg-body", children: message.text })
        ] }, `${message.id}:${message.seq ?? "x"}`);
      }),
      stream !== null && stream.text !== "" && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("article", { className: "sectary-msg sectary-msg-assistant sectary-msg-streaming", children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("header", { className: "sectary-msg-head", children: [
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "sectary-msg-role", children: t("conv.assistant") }),
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "sectary-tag", children: t("conv.streaming") })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "sectary-msg-body", children: stream.text })
      ] })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "sectary-composer-wrap", children: [
      running && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "sectary-running", children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "sectary-dot", "aria-hidden": "true" }),
        t("conv.running")
      ] }),
      error !== "" && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { className: "sectary-error", role: "alert", children: error }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("form", { className: "sectary-composer", onSubmit, children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
          "textarea",
          {
            className: "sectary-textarea sectary-composer-input",
            rows: 3,
            value: draft,
            onChange: (event) => setDraft(event.target.value),
            onKeyDown,
            placeholder: ready ? t("conv.placeholder") : t("state.placeholder"),
            disabled: !ready || sending,
            "aria-label": t("conv.placeholder")
          }
        ),
        /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "sectary-composer-bar", children: [
          /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", { className: "sectary-field-inline", children: [
            /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "sectary-muted sectary-small", children: t("conv.modeLabel") }),
            /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("select", { className: "sectary-select sectary-select-small", value: mode, onChange: (event) => setMode(event.target.value === "steer" ? "steer" : "followup"), disabled: !ready || sending, children: [
              /* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", { value: "followup", children: t("conv.mode.followup") }),
              /* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", { value: "steer", children: t("conv.mode.steer") })
            ] })
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "sectary-actions sectary-actions-end", children: [
            running && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", { type: "button", className: "sectary-btn sectary-btn-danger", disabled: !ready || cancelling, onClick: () => void cancel(), children: cancelling ? t("conv.stopping") : t("conv.stop") }),
            /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", { type: "submit", className: "sectary-btn sectary-btn-primary", disabled: !ready || sending || draft.trim() === "", children: sending ? t("conv.sending") : t("conv.send") })
          ] })
        ] })
      ] })
    ] })
  ] });
}

// client/control.tsx
var import_react2 = require("react");
var import_jsx_runtime2 = require("react/jsx-runtime");
function statusLabel(t, prefix, status) {
  return t(`${prefix}.${status}`);
}
function TasksPanel({ call, t, online, revision, onNotice, onRefresh, onOpenWorker }) {
  const [tasks, setTasks] = (0, import_react2.useState)([]);
  const [workspaces, setWorkspaces] = (0, import_react2.useState)([]);
  const [loading, setLoading] = (0, import_react2.useState)(true);
  const [error, setError] = (0, import_react2.useState)("");
  const [openId, setOpenId] = (0, import_react2.useState)(null);
  const [title, setTitle] = (0, import_react2.useState)("");
  const [instruction, setInstruction] = (0, import_react2.useState)("");
  const [workspaceId, setWorkspaceId] = (0, import_react2.useState)("");
  const [advanced, setAdvanced] = (0, import_react2.useState)(false);
  const [cwd, setCwd] = (0, import_react2.useState)("");
  const [preset, setPreset] = (0, import_react2.useState)("");
  const [dispatching, setDispatching] = (0, import_react2.useState)(false);
  const [drafts, setDrafts] = (0, import_react2.useState)({});
  const [modes, setModes] = (0, import_react2.useState)({});
  const [messageBusy, setMessageBusy] = (0, import_react2.useState)(null);
  const [cancelBusy, setCancelBusy] = (0, import_react2.useState)(null);
  (0, import_react2.useEffect)(() => {
    if (!online) {
      setLoading(false);
      return;
    }
    const abort = new AbortController();
    setLoading(true);
    setError("");
    Promise.all([
      call("tasks.list", {}, abort.signal),
      call("workspaces.list", {}, abort.signal)
    ]).then(([list, workspaceList]) => {
      if (abort.signal.aborted) return;
      setTasks(list);
      setWorkspaces(workspaceList);
      setLoading(false);
    }).catch((err) => {
      if (abort.signal.aborted || isAbort(err)) return;
      setLoading(false);
      setError(errorText(err, t));
    });
    return () => abort.abort();
  }, [online, revision, call, t]);
  const dispatch = async (event) => {
    event.preventDefault();
    const cleanTitle = title.trim();
    const cleanInstruction = instruction.trim();
    if (cleanTitle === "") {
      setError(t("tasks.titleRequired"));
      return;
    }
    if (cleanInstruction === "") {
      setError(t("tasks.instructionRequired"));
      return;
    }
    setDispatching(true);
    setError("");
    try {
      const payload = { requestId: requestId(), title: cleanTitle, instruction: cleanInstruction };
      if (workspaceId !== "") payload.workspaceId = workspaceId;
      else if (cwd.trim() !== "") payload.cwd = cwd.trim();
      if (preset.trim() !== "") payload.agentPreset = preset.trim();
      const task = await call("tasks.dispatch", payload);
      setTitle("");
      setInstruction("");
      setOpenId(task.id);
      onNotice(t("tasks.dispatched"));
      onRefresh();
    } catch (err) {
      setError(errorText(err, t));
    } finally {
      setDispatching(false);
    }
  };
  const sendMessage = async (task) => {
    const text = (drafts[task.id] ?? "").trim();
    if (text === "" || messageBusy !== null) return;
    setMessageBusy(task.id);
    setError("");
    try {
      await call("tasks.message", { id: task.id, text, mode: modes[task.id] ?? "followup" });
      setDrafts((prev) => ({ ...prev, [task.id]: "" }));
      onNotice(t("tasks.messageSent"));
      onRefresh();
    } catch (err) {
      setError(errorText(err, t));
    } finally {
      setMessageBusy(null);
    }
  };
  const cancelTask = async (task) => {
    if (cancelBusy !== null) return;
    if (!window.confirm(t("tasks.cancelConfirm"))) return;
    setCancelBusy(task.id);
    setError("");
    try {
      const result = await call("tasks.cancel", { id: task.id });
      onNotice(result.cancelled ? t("tasks.cancelledTask") : t("tasks.cancelNotActive"));
      onRefresh();
    } catch (err) {
      setError(errorText(err, t));
    } finally {
      setCancelBusy(null);
    }
  };
  const updateDraft = (id, text) => setDrafts((prev) => ({ ...prev, [id]: text }));
  const setMode = (id, value) => setModes((prev) => ({ ...prev, [id]: value === "steer" ? "steer" : "followup" }));
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "sectary-panel", children: [
    /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("section", { className: "sectary-card", children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("h2", { className: "sectary-section-title", children: t("tasks.dispatchTitle") }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("form", { className: "sectary-form", onSubmit: (event) => void dispatch(event), children: [
        /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("label", { className: "sectary-field", children: [
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "sectary-label", children: t("tasks.titleLabel") }),
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("input", { className: "sectary-input", type: "text", value: title, maxLength: 120, onChange: (event) => setTitle(event.target.value), placeholder: t("tasks.titlePlaceholder"), disabled: !online || dispatching })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("label", { className: "sectary-field", children: [
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "sectary-label", children: t("tasks.instructionLabel") }),
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("textarea", { className: "sectary-textarea", rows: 4, value: instruction, onChange: (event) => setInstruction(event.target.value), placeholder: t("tasks.instructionPlaceholder"), disabled: !online || dispatching })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("label", { className: "sectary-field", children: [
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "sectary-label", children: t("tasks.workspaceLabel") }),
          /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("select", { className: "sectary-select", value: workspaceId, onChange: (event) => setWorkspaceId(event.target.value), disabled: !online || dispatching, children: [
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("option", { value: "", children: t("tasks.defaultWorkspace") }),
            workspaces.map((workspace) => /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("option", { value: workspace.id, children: [
              workspace.title,
              workspace.path === void 0 ? "" : ` — ${workspace.path}`
            ] }, workspace.id))
          ] })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("button", { type: "button", className: "sectary-btn sectary-btn-ghost sectary-advanced-toggle", onClick: () => setAdvanced((value) => !value), "aria-expanded": advanced, children: advanced ? t("common.hide") : t("tasks.advanced") }),
        advanced && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "sectary-grid-2", children: [
          /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("label", { className: "sectary-field", children: [
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "sectary-label", children: t("tasks.cwdLabel") }),
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("input", { className: "sectary-input", type: "text", value: cwd, onChange: (event) => setCwd(event.target.value), placeholder: t("tasks.cwdPlaceholder"), disabled: !online || dispatching || workspaceId !== "" })
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("label", { className: "sectary-field", children: [
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "sectary-label", children: t("tasks.presetLabel") }),
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("input", { className: "sectary-input", type: "text", value: preset, onChange: (event) => setPreset(event.target.value), placeholder: t("tasks.presetPlaceholder"), disabled: !online || dispatching })
          ] })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { className: "sectary-actions", children: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("button", { type: "submit", className: "sectary-btn sectary-btn-primary", disabled: !online || dispatching, children: dispatching ? t("tasks.dispatching") : t("tasks.dispatch") }) })
      ] })
    ] }),
    error !== "" && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { className: "sectary-error", role: "alert", children: error }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "sectary-section-head", children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("h2", { className: "sectary-section-title", children: t("tasks.listTitle") }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "sectary-muted sectary-small", children: t("tasks.count", { count: tasks.length }) }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("button", { type: "button", className: "sectary-btn sectary-btn-ghost sectary-btn-small", onClick: onRefresh, disabled: !online, children: t("tasks.refresh") })
    ] }),
    loading && tasks.length === 0 && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { className: "sectary-hint", children: t("tasks.loading") }),
    !loading && tasks.length === 0 && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { className: "sectary-empty", children: t("tasks.empty") }),
    tasks.map((task) => {
      const open = openId === task.id;
      const draft = drafts[task.id] ?? "";
      return /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("article", { className: `sectary-card sectary-task${open ? " is-open" : ""}`, children: [
        /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("header", { className: "sectary-row sectary-row-between", children: [
          /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "sectary-row sectary-row-wrap", children: [
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("h3", { className: "sectary-card-title", children: task.title }),
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: `sectary-badge is-${task.status}`, children: statusLabel(t, "tasks.status", task.status) }),
            task.pendingInteraction === true && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "sectary-badge is-waiting_interaction", children: t("tasks.pendingInteraction") })
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("span", { className: "sectary-muted sectary-small", children: [
            t("tasks.updatedAt"),
            ": ",
            formatTime(task.updatedAt)
          ] })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "sectary-actions", children: [
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("button", { type: "button", className: "sectary-btn sectary-btn-ghost sectary-btn-small", onClick: () => setOpenId(open ? null : task.id), children: open ? t("tasks.hide") : t("tasks.view") }),
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("button", { type: "button", className: "sectary-btn sectary-btn-ghost sectary-btn-small", onClick: () => onOpenWorker(task.workerSessionId), children: t("tasks.openSession") })
        ] }),
        open && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "sectary-task-detail", children: [
          /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "sectary-kv", children: [
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "sectary-muted", children: t("tasks.instruction") }),
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { className: "sectary-pre", children: task.instruction })
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "sectary-kv", children: [
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "sectary-muted", children: t("tasks.worker") }),
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("code", { className: "sectary-code", children: task.workerSessionId })
          ] }),
          task.cwd !== void 0 && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "sectary-kv", children: [
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "sectary-muted", children: "cwd" }),
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("code", { className: "sectary-code", children: task.cwd })
          ] }),
          task.agentPreset !== void 0 && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "sectary-kv", children: [
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "sectary-muted", children: "preset" }),
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("code", { className: "sectary-code", children: task.agentPreset })
          ] }),
          task.lastReply !== void 0 && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "sectary-kv", children: [
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "sectary-muted", children: t("tasks.lastReply") }),
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { className: "sectary-pre", children: task.lastReply })
          ] }),
          task.error !== void 0 && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "sectary-kv", children: [
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "sectary-muted", children: t("tasks.error") }),
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { className: "sectary-pre sectary-error", children: task.error })
          ] }),
          task.pendingInteraction === true && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("p", { className: "sectary-hint", children: [
            t("tasks.pendingInteraction"),
            ": ",
            t("tasks.openSession")
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "sectary-followup", children: [
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { className: "sectary-label", children: t("tasks.followupTitle") }),
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("textarea", { className: "sectary-textarea", rows: 2, value: draft, onChange: (event) => updateDraft(task.id, event.target.value), placeholder: t("tasks.messagePlaceholder"), disabled: !online || messageBusy === task.id }),
            /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "sectary-row sectary-row-between sectary-row-wrap", children: [
              /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("label", { className: "sectary-field-inline", children: [
                /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "sectary-muted sectary-small", children: "Mode" }),
                /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("select", { className: "sectary-select sectary-select-small", value: modes[task.id] ?? "followup", onChange: (event) => setMode(task.id, event.target.value), disabled: !online || messageBusy === task.id, children: [
                  /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("option", { value: "followup", children: t("tasks.modeFollowup") }),
                  /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("option", { value: "steer", children: t("tasks.modeSteer") })
                ] })
              ] }),
              /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "sectary-actions", children: [
                /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("button", { type: "button", className: "sectary-btn sectary-btn-primary sectary-btn-small", disabled: !online || messageBusy === task.id || draft.trim() === "", onClick: () => void sendMessage(task), children: messageBusy === task.id ? t("tasks.sendingMessage") : t("tasks.sendMessage") }),
                /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("button", { type: "button", className: "sectary-btn sectary-btn-danger sectary-btn-small", disabled: !online || cancelBusy === task.id, onClick: () => void cancelTask(task), children: cancelBusy === task.id ? t("tasks.cancelling") : t("tasks.cancelTask") })
              ] })
            ] })
          ] })
        ] })
      ] }, task.id);
    })
  ] });
}
function rruleOf(schedule) {
  const timing = schedule.timing;
  if (typeof timing === "object" && timing !== null && !Array.isArray(timing)) {
    const value = timing.rrule;
    if (typeof value === "string") return value;
  }
  return "";
}
function SchedulesPanel({ call, t, online, available, revision, onNotice, onRefresh }) {
  const [schedules, setSchedules] = (0, import_react2.useState)([]);
  const [loading, setLoading] = (0, import_react2.useState)(true);
  const [error, setError] = (0, import_react2.useState)("");
  const [title, setTitle] = (0, import_react2.useState)("");
  const [prompt, setPrompt] = (0, import_react2.useState)("");
  const [rrule, setRrule] = (0, import_react2.useState)("");
  const [creating, setCreating] = (0, import_react2.useState)(false);
  const [editingId, setEditingId] = (0, import_react2.useState)(null);
  const [editTitle, setEditTitle] = (0, import_react2.useState)("");
  const [editPrompt, setEditPrompt] = (0, import_react2.useState)("");
  const [editRrule, setEditRrule] = (0, import_react2.useState)("");
  const [editing, setEditing] = (0, import_react2.useState)(false);
  const [busyId, setBusyId] = (0, import_react2.useState)(null);
  (0, import_react2.useEffect)(() => {
    if (!online || !available) {
      setLoading(false);
      setSchedules([]);
      return;
    }
    const abort = new AbortController();
    setLoading(true);
    setError("");
    call("schedules.list", {}, abort.signal).then((list) => {
      if (abort.signal.aborted) return;
      setSchedules(list);
      setLoading(false);
    }).catch((err) => {
      if (abort.signal.aborted || isAbort(err)) return;
      setLoading(false);
      setError(errorText(err, t));
    });
    return () => abort.abort();
  }, [online, available, revision, call, t]);
  const resetEdit = () => {
    setEditingId(null);
    setEditTitle("");
    setEditPrompt("");
    setEditRrule("");
  };
  const create = async (event) => {
    event.preventDefault();
    const cleanTitle = title.trim();
    const cleanPrompt = prompt.trim();
    const cleanRrule = rrule.trim();
    if (cleanTitle === "") {
      setError(t("schedules.titleRequired"));
      return;
    }
    if (cleanPrompt === "") {
      setError(t("schedules.promptRequired"));
      return;
    }
    if (cleanRrule === "") {
      setError(t("schedules.rruleRequired"));
      return;
    }
    setCreating(true);
    setError("");
    try {
      await call("schedules.create", { title: cleanTitle, prompt: cleanPrompt, rrule: cleanRrule });
      setTitle("");
      setPrompt("");
      setRrule("");
      onNotice(t("schedules.created"));
      onRefresh();
    } catch (err) {
      setError(errorText(err, t));
    } finally {
      setCreating(false);
    }
  };
  const startEdit = (schedule) => {
    setEditingId(schedule.id);
    setEditTitle(schedule.title);
    setEditPrompt(schedule.prompt);
    setEditRrule(rruleOf(schedule));
    setError("");
  };
  const saveEdit = async (event) => {
    event.preventDefault();
    if (editingId === null) return;
    const current = schedules.find((item) => item.id === editingId);
    const cleanTitle = editTitle.trim();
    const cleanPrompt = editPrompt.trim();
    const cleanRrule = editRrule.trim();
    if (cleanTitle === "") {
      setError(t("schedules.titleRequired"));
      return;
    }
    if (cleanPrompt === "") {
      setError(t("schedules.promptRequired"));
      return;
    }
    if (cleanRrule === "") {
      setError(t("schedules.rruleRequired"));
      return;
    }
    setEditing(true);
    setError("");
    try {
      const input = { id: editingId, title: cleanTitle, prompt: cleanPrompt, rrule: cleanRrule };
      if (current?.updatedAt !== void 0) input.expectedUpdatedAt = current.updatedAt;
      await call("schedules.update", input);
      resetEdit();
      onNotice(t("schedules.updated"));
      onRefresh();
    } catch (err) {
      setError(errorText(err, t));
    } finally {
      setEditing(false);
    }
  };
  const mutate = async (schedule, action) => {
    if (busyId !== null) return;
    if (action === "delete" && !window.confirm(t("schedules.deleteConfirm"))) return;
    setBusyId(schedule.id);
    setError("");
    try {
      if (action === "toggle") {
        const input = { id: schedule.id, active: schedule.status !== "active" };
        if (schedule.updatedAt !== void 0) input.expectedUpdatedAt = schedule.updatedAt;
        await call("schedules.update", input);
        onNotice(schedule.status === "active" ? t("schedules.paused") : t("schedules.resumed"));
      } else if (action === "run") {
        await call("schedules.run", { id: schedule.id });
        onNotice(t("schedules.runQueued"));
      } else {
        await call("schedules.delete", { id: schedule.id });
        if (editingId === schedule.id) resetEdit();
        onNotice(t("schedules.deleted"));
      }
      onRefresh();
    } catch (err) {
      setError(errorText(err, t));
    } finally {
      setBusyId(null);
    }
  };
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "sectary-panel", children: [
    !available && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { className: "sectary-hint", children: t("error.coreUnavailable") }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("section", { className: "sectary-card", children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("h2", { className: "sectary-section-title", children: t("schedules.createTitle") }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("form", { className: "sectary-form", onSubmit: (event) => void create(event), children: [
        /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("label", { className: "sectary-field", children: [
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "sectary-label", children: t("schedules.titleLabel") }),
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("input", { className: "sectary-input", type: "text", value: title, onChange: (event) => setTitle(event.target.value), placeholder: t("schedules.titlePlaceholder"), disabled: !online || !available || creating })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("label", { className: "sectary-field", children: [
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "sectary-label", children: t("schedules.promptLabel") }),
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("textarea", { className: "sectary-textarea", rows: 3, value: prompt, onChange: (event) => setPrompt(event.target.value), placeholder: t("schedules.promptPlaceholder"), disabled: !online || !available || creating })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("label", { className: "sectary-field", children: [
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "sectary-label", children: t("schedules.rruleLabel") }),
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("input", { className: "sectary-input sectary-mono", type: "text", value: rrule, onChange: (event) => setRrule(event.target.value), placeholder: t("schedules.rrulePlaceholder"), disabled: !online || !available || creating })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { className: "sectary-actions", children: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("button", { type: "submit", className: "sectary-btn sectary-btn-primary", disabled: !online || !available || creating, children: creating ? t("schedules.creating") : t("schedules.create") }) })
      ] })
    ] }),
    editingId !== null && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("section", { className: "sectary-card sectary-card-accent", children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("h2", { className: "sectary-section-title", children: t("schedules.editTitle") }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("form", { className: "sectary-form", onSubmit: (event) => void saveEdit(event), children: [
        /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("label", { className: "sectary-field", children: [
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "sectary-label", children: t("schedules.titleLabel") }),
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("input", { className: "sectary-input", type: "text", value: editTitle, onChange: (event) => setEditTitle(event.target.value), disabled: editing })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("label", { className: "sectary-field", children: [
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "sectary-label", children: t("schedules.promptLabel") }),
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("textarea", { className: "sectary-textarea", rows: 3, value: editPrompt, onChange: (event) => setEditPrompt(event.target.value), disabled: editing })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("label", { className: "sectary-field", children: [
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "sectary-label", children: t("schedules.rruleLabel") }),
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("input", { className: "sectary-input sectary-mono", type: "text", value: editRrule, onChange: (event) => setEditRrule(event.target.value), placeholder: t("schedules.rrulePlaceholder"), disabled: editing })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "sectary-actions", children: [
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("button", { type: "button", className: "sectary-btn sectary-btn-ghost", onClick: resetEdit, disabled: editing, children: t("schedules.cancelEdit") }),
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("button", { type: "submit", className: "sectary-btn sectary-btn-primary", disabled: !online || !available || editing, children: editing ? t("schedules.saving") : t("schedules.save") })
        ] })
      ] })
    ] }),
    error !== "" && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { className: "sectary-error", role: "alert", children: error }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "sectary-section-head", children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("h2", { className: "sectary-section-title", children: t("schedules.listTitle") }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("button", { type: "button", className: "sectary-btn sectary-btn-ghost sectary-btn-small", onClick: onRefresh, disabled: !online || !available, children: t("schedules.reload") })
    ] }),
    loading && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { className: "sectary-hint", children: t("schedules.loading") }),
    !loading && available && schedules.length === 0 && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { className: "sectary-empty", children: t("schedules.empty") }),
    schedules.map((schedule) => /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("article", { className: "sectary-card sectary-schedule", children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("header", { className: "sectary-row sectary-row-between", children: [
        /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "sectary-row sectary-row-wrap", children: [
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("h3", { className: "sectary-card-title", children: schedule.title }),
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: `sectary-badge is-${schedule.status}`, children: statusLabel(t, "schedules.status", schedule.status) })
        ] }),
        schedule.nextAt !== void 0 && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("span", { className: "sectary-muted sectary-small", children: [
          t("schedules.nextAt"),
          ": ",
          formatTime(schedule.nextAt)
        ] })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { className: "sectary-pre", children: schedule.prompt }),
      rruleOf(schedule) !== "" && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("code", { className: "sectary-code", children: rruleOf(schedule) }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "sectary-actions", children: [
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("button", { type: "button", className: "sectary-btn sectary-btn-ghost sectary-btn-small", onClick: () => startEdit(schedule), disabled: !online || !available || busyId !== null, children: t("schedules.edit") }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("button", { type: "button", className: "sectary-btn sectary-btn-ghost sectary-btn-small", onClick: () => void mutate(schedule, "run"), disabled: !online || !available || busyId !== null || schedule.status === "ended", children: t("schedules.run") }),
        schedule.status !== "ended" && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("button", { type: "button", className: "sectary-btn sectary-btn-ghost sectary-btn-small", onClick: () => void mutate(schedule, "toggle"), disabled: !online || !available || busyId !== null, children: schedule.status === "active" ? t("schedules.pause") : t("schedules.resume") }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("button", { type: "button", className: "sectary-btn sectary-btn-danger sectary-btn-small", onClick: () => void mutate(schedule, "delete"), disabled: !online || !available || busyId !== null, children: t("schedules.delete") })
      ] })
    ] }, schedule.id))
  ] });
}
function SoulPanel({ call, t, online, revision, onNotice, onRefresh }) {
  const [soul, setSoul] = (0, import_react2.useState)(null);
  const [draft, setDraft] = (0, import_react2.useState)("");
  const [baseline, setBaseline] = (0, import_react2.useState)("");
  const [loading, setLoading] = (0, import_react2.useState)(true);
  const [saving, setSaving] = (0, import_react2.useState)(false);
  const [resetting, setResetting] = (0, import_react2.useState)(false);
  const [error, setError] = (0, import_react2.useState)("");
  const [localRevision, setLocalRevision] = (0, import_react2.useState)(0);
  (0, import_react2.useEffect)(() => {
    if (!online) {
      setLoading(false);
      return;
    }
    const abort = new AbortController();
    setLoading(true);
    setError("");
    call("soul.read", {}, abort.signal).then((result) => {
      if (abort.signal.aborted) return;
      setSoul(result);
      setDraft(result.content);
      setBaseline(result.content);
      setLoading(false);
    }).catch((err) => {
      if (abort.signal.aborted || isAbort(err)) return;
      setLoading(false);
      setError(errorText(err, t));
    });
    return () => abort.abort();
  }, [online, revision, localRevision, call, t]);
  const bytes = new TextEncoder().encode(draft).length;
  const overLimit = bytes > SECTARY_SOUL_MAX_BYTES;
  const dirty = draft !== baseline;
  const save = async () => {
    if (saving || overLimit || !online) return;
    setSaving(true);
    setError("");
    try {
      const result = await call("soul.write", { content: draft });
      setSoul(result);
      setDraft(result.content);
      setBaseline(result.content);
      onNotice(t("soul.saved"));
      onRefresh();
    } catch (err) {
      setError(errorText(err, t));
    } finally {
      setSaving(false);
    }
  };
  const reset = async () => {
    if (resetting || !online) return;
    if (!window.confirm(t("soul.resetConfirm"))) return;
    setResetting(true);
    setError("");
    try {
      const result = await call("soul.reset", {});
      setSoul(result);
      setDraft(result.content);
      setBaseline(result.content);
      onNotice(t("soul.resetDone"));
      onRefresh();
    } catch (err) {
      setError(errorText(err, t));
    } finally {
      setResetting(false);
    }
  };
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { className: "sectary-panel", children: /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("section", { className: "sectary-card sectary-soul", children: [
    /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "sectary-section-head", children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("h2", { className: "sectary-section-title", children: t("soul.title") }),
      soul !== null && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(import_jsx_runtime2.Fragment, { children: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: `sectary-bytes${overLimit ? " is-over" : ""}`, children: overLimit ? t("soul.bytesOver", { bytes, max: SECTARY_SOUL_MAX_BYTES }) : t("soul.bytes", { bytes, max: SECTARY_SOUL_MAX_BYTES }) }) })
    ] }),
    soul !== null && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "sectary-kv", children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "sectary-muted", children: t("soul.path") }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("code", { className: "sectary-code", children: soul.state.displayPath })
    ] }),
    soul?.state.error !== void 0 && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("p", { className: "sectary-warning", children: [
      t("soul.stateError"),
      ": ",
      soul.state.error
    ] }),
    soul !== null && !soul.state.exists && soul.content !== "" && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { className: "sectary-warning", children: t("soul.stale") }),
    loading && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { className: "sectary-hint", children: t("soul.loading") }),
    error !== "" && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { className: "sectary-error", role: "alert", children: error }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("label", { className: "sectary-field", children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "sectary-label", children: t("soul.editorLabel") }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("textarea", { className: "sectary-textarea sectary-soul-editor", rows: 16, value: draft, spellCheck: false, onChange: (event) => setDraft(event.target.value), disabled: !online || loading || saving || resetting, "aria-label": t("soul.editorLabel") })
    ] }),
    overLimit && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { className: "sectary-error", role: "alert", children: t("soul.overLimit") }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "sectary-row sectary-row-between sectary-row-wrap sectary-soul-bar", children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "sectary-muted sectary-small", children: dirty ? t("soul.unsaved") : t("soul.clean") }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "sectary-actions", children: [
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("button", { type: "button", className: "sectary-btn sectary-btn-ghost", onClick: () => setLocalRevision((value) => value + 1), disabled: !online || loading || saving || resetting, children: t("soul.reload") }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("button", { type: "button", className: "sectary-btn sectary-btn-danger", onClick: () => void reset(), disabled: !online || loading || saving || resetting, children: resetting ? t("soul.resetting") : t("soul.reset") }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("button", { type: "button", className: "sectary-btn sectary-btn-primary", onClick: () => void save(), disabled: !online || loading || saving || resetting || !dirty || overLimit, children: saving ? t("soul.saving") : t("soul.save") })
      ] })
    ] })
  ] }) });
}
function ApiPanel({ call, t, online, revision, onNotice, onRefresh }) {
  const [tokens, setTokens] = (0, import_react2.useState)([]);
  const [loading, setLoading] = (0, import_react2.useState)(true);
  const [error, setError] = (0, import_react2.useState)("");
  const [label, setLabel] = (0, import_react2.useState)("");
  const [scopes, setScopes] = (0, import_react2.useState)({ read: true, write: false });
  const [creating, setCreating] = (0, import_react2.useState)(false);
  const [created, setCreated] = (0, import_react2.useState)(null);
  const [copied, setCopied] = (0, import_react2.useState)(false);
  const [revokingId, setRevokingId] = (0, import_react2.useState)(null);
  (0, import_react2.useEffect)(() => {
    if (!online) {
      setLoading(false);
      return;
    }
    const abort = new AbortController();
    setLoading(true);
    setError("");
    call("tokens.list", {}, abort.signal).then((list) => {
      if (abort.signal.aborted) return;
      setTokens(list);
      setLoading(false);
    }).catch((err) => {
      if (abort.signal.aborted || isAbort(err)) return;
      setLoading(false);
      setError(errorText(err, t));
    });
    return () => abort.abort();
  }, [online, revision, call, t]);
  const create = async (event) => {
    event.preventDefault();
    const cleanLabel = label.trim();
    if (cleanLabel === "") {
      setError(t("tokens.labelRequired"));
      return;
    }
    const selected = [];
    if (scopes.read) selected.push("read");
    if (scopes.write) selected.push("write");
    if (selected.length === 0) {
      setError(t("tokens.scopesRequired"));
      return;
    }
    setCreating(true);
    setError("");
    try {
      const result = await call("tokens.create", { label: cleanLabel, scopes: selected });
      setCreated(result);
      setCopied(false);
      setLabel("");
      onNotice(t("tokens.tokenReady"));
      onRefresh();
    } catch (err) {
      setError(errorText(err, t));
    } finally {
      setCreating(false);
    }
  };
  const copy = async () => {
    if (created === null) return;
    try {
      if (typeof navigator === "undefined" || navigator.clipboard === void 0) throw new Error(t("error.transport"));
      await navigator.clipboard.writeText(created.token);
      setCopied(true);
      onNotice(t("common.copied"));
    } catch (err) {
      setError(errorText(err, t));
    }
  };
  const revoke = async (token) => {
    if (revokingId !== null) return;
    if (!window.confirm(t("tokens.revokeConfirm"))) return;
    setRevokingId(token.id);
    setError("");
    try {
      await call("tokens.revoke", { id: token.id });
      if (created?.view.id === token.id) setCreated(null);
      onNotice(t("tokens.revokeConfirmAction"));
      onRefresh();
    } catch (err) {
      setError(errorText(err, t));
    } finally {
      setRevokingId(null);
    }
  };
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "sectary-panel", children: [
    /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("section", { className: "sectary-card sectary-api-base", children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("h2", { className: "sectary-section-title", children: t("tokens.title") }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { className: "sectary-muted sectary-small", children: t("tokens.basePath") }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("code", { className: "sectary-code", children: SECTARY_API_BASE })
    ] }),
    created !== null && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("section", { className: "sectary-card sectary-token-ready", role: "status", children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "sectary-section-head", children: [
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("h2", { className: "sectary-section-title", children: t("tokens.tokenReady") }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("button", { type: "button", className: "sectary-btn sectary-btn-ghost sectary-btn-small", onClick: () => {
          setCreated(null);
          setCopied(false);
        }, children: t("common.dismiss") })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { className: "sectary-warning", children: t("tokens.tokenOnce") }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "sectary-token-row", children: [
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("code", { className: "sectary-token-value", children: created.token }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("button", { type: "button", className: "sectary-btn sectary-btn-primary sectary-btn-small", onClick: () => void copy(), children: copied ? t("common.copied") : t("tokens.copy") })
      ] })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("section", { className: "sectary-card", children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("h2", { className: "sectary-section-title", children: t("tokens.createTitle") }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("form", { className: "sectary-form", onSubmit: (event) => void create(event), children: [
        /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("label", { className: "sectary-field", children: [
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "sectary-label", children: t("tokens.labelLabel") }),
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("input", { className: "sectary-input", type: "text", value: label, onChange: (event) => setLabel(event.target.value), placeholder: t("tokens.labelPlaceholder"), disabled: !online || creating })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("fieldset", { className: "sectary-fieldset", children: [
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("legend", { className: "sectary-label", children: t("tokens.scopesLabel") }),
          /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "sectary-row sectary-row-wrap", children: [
            /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("label", { className: "sectary-check", children: [
              /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("input", { type: "checkbox", checked: scopes.read, onChange: (event) => setScopes((prev) => ({ ...prev, read: event.target.checked })), disabled: !online || creating }),
              /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { children: t("tokens.scope.read") })
            ] }),
            /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("label", { className: "sectary-check", children: [
              /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("input", { type: "checkbox", checked: scopes.write, onChange: (event) => setScopes((prev) => ({ ...prev, write: event.target.checked })), disabled: !online || creating }),
              /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { children: t("tokens.scope.write") })
            ] })
          ] })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { className: "sectary-actions", children: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("button", { type: "submit", className: "sectary-btn sectary-btn-primary", disabled: !online || creating, children: creating ? t("tokens.creating") : t("tokens.create") }) })
      ] })
    ] }),
    error !== "" && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { className: "sectary-error", role: "alert", children: error }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "sectary-section-head", children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("h2", { className: "sectary-section-title", children: t("tokens.listTitle") }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("button", { type: "button", className: "sectary-btn sectary-btn-ghost sectary-btn-small", onClick: onRefresh, disabled: !online, children: t("common.refresh") })
    ] }),
    loading && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { className: "sectary-hint", children: t("tokens.loading") }),
    !loading && tokens.length === 0 && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { className: "sectary-empty", children: t("tokens.empty") }),
    tokens.map((token) => /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("article", { className: "sectary-card sectary-token", children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("header", { className: "sectary-row sectary-row-between", children: [
        /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "sectary-row sectary-row-wrap", children: [
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("h3", { className: "sectary-card-title", children: token.label }),
          token.scopes.map((scope) => /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "sectary-badge", children: t(`tokens.scope.${scope}`) }, scope))
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("button", { type: "button", className: "sectary-btn sectary-btn-danger sectary-btn-small", onClick: () => void revoke(token), disabled: !online || revokingId !== null, children: t("tokens.revoke") })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "sectary-token-meta", children: [
        /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("span", { className: "sectary-muted sectary-small", children: [
          t("tokens.prefix"),
          ":"
        ] }),
        " ",
        /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("code", { className: "sectary-code", children: [
          token.prefix,
          "…"
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("span", { className: "sectary-muted sectary-small", children: [
          t("tokens.createdAt"),
          ": ",
          formatTime(token.createdAt)
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("span", { className: "sectary-muted sectary-small", children: [
          t("tokens.lastUsedAt"),
          ": ",
          token.lastUsedAt === void 0 ? t("tokens.never") : formatTime(token.lastUsedAt)
        ] })
      ] })
    ] }, token.id))
  ] });
}

// client/model.tsx
var import_react3 = require("react");
var import_jsx_runtime3 = require("react/jsx-runtime");
function selectionLabel(t, selection) {
  if (selection === void 0) return t("model.currentNone");
  const effort = selection.reasoningEffort === void 0 ? t("model.followDefaultEffort") : selection.reasoningEffort;
  return `${selection.provider}/${selection.model} · ${t("model.reasoning")}: ${effort}`;
}
function draftFromCatalog(value) {
  const current = value.current;
  const provider = value.providers.find((item) => item.id === current?.provider && item.models.length > 0) ?? value.providers.find((item) => item.models.length > 0);
  const model = provider?.models.find((item) => item.id === current?.model) ?? provider?.models[0];
  const matchesCurrent = provider?.id === current?.provider && model?.id === current?.model;
  return {
    providerId: provider?.id ?? current?.provider ?? "",
    modelId: model?.id ?? current?.model ?? "",
    effort: matchesCurrent ? current?.reasoningEffort ?? "" : ""
  };
}
function ModelPanel({ call, t, online, available, revision, onNotice, onRefresh }) {
  const [catalog, setCatalog] = (0, import_react3.useState)(null);
  const [providerId, setProviderId] = (0, import_react3.useState)("");
  const [modelId, setModelId] = (0, import_react3.useState)("");
  const [effort, setEffort] = (0, import_react3.useState)("");
  const [loading, setLoading] = (0, import_react3.useState)(true);
  const [saving, setSaving] = (0, import_react3.useState)(false);
  const [error, setError] = (0, import_react3.useState)("");
  (0, import_react3.useEffect)(() => {
    if (!online) {
      setLoading(false);
      return;
    }
    const abort = new AbortController();
    setLoading(true);
    setError("");
    call("model.catalog", {}, abort.signal).then((value) => {
      if (abort.signal.aborted) return;
      const draft = draftFromCatalog(value);
      setCatalog(value);
      setProviderId(draft.providerId);
      setModelId(draft.modelId);
      setEffort(draft.effort);
      setLoading(false);
    }).catch((err) => {
      if (abort.signal.aborted || isAbort(err)) return;
      setLoading(false);
      setError(errorText(err, t));
    });
    return () => abort.abort();
  }, [online, revision, call, t]);
  const providers = catalog?.providers ?? [];
  const selectedProvider = providers.find((item) => item.id === providerId);
  const selectedModel = selectedProvider?.models.find((item) => item.id === modelId);
  const reasoning = selectedModel?.reasoning;
  const efforts = reasoning?.efforts ?? [];
  const editable = online && available && catalog !== null && !loading && !saving;
  const hasSelection = providerId !== "" && modelId !== "" && selectedModel !== void 0;
  const current = catalog?.current;
  const dirty = current === void 0 ? hasSelection : current.provider !== providerId || current.model !== modelId || (current.reasoningEffort ?? "") !== effort;
  const defaultEffortLabel = reasoning?.defaultEffort === void 0 ? void 0 : efforts.find((item) => item.id === reasoning.defaultEffort)?.name ?? reasoning.defaultEffort;
  const changeProvider = (nextId) => {
    setProviderId(nextId);
    const nextProvider = providers.find((item) => item.id === nextId);
    setModelId(nextProvider?.models[0]?.id ?? "");
    setEffort("");
  };
  const changeModel = (nextId) => {
    setModelId(nextId);
    setEffort("");
  };
  const reload = () => {
    if (!online || loading || saving) return;
    setError("");
    onRefresh();
  };
  const save = async (event) => {
    event.preventDefault();
    if (!editable) return;
    if (!hasSelection) {
      setError(t("model.selectRequired"));
      return;
    }
    setSaving(true);
    setError("");
    try {
      const value = await call("model.select", { provider: providerId, model: modelId, reasoningEffort: effort === "" ? null : effort });
      const draft = draftFromCatalog(value);
      setCatalog(value);
      setProviderId(draft.providerId);
      setModelId(draft.modelId);
      setEffort(draft.effort);
      onNotice(t("model.saved"));
      onRefresh();
    } catch (err) {
      setError(errorText(err, t));
    } finally {
      setSaving(false);
    }
  };
  return /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("div", { className: "sectary-panel", children: /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("section", { className: "sectary-card sectary-model", children: [
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("div", { className: "sectary-section-head", children: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("h2", { className: "sectary-section-title", children: t("model.title") }) }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { className: "sectary-hint", children: t("model.intro") }),
    !available && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { className: "sectary-warning", children: t("model.unavailableHint") }),
    loading && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { className: "sectary-hint", children: t("model.loading") }),
    error !== "" && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { className: "sectary-error", role: "alert", children: error }),
    catalog !== null && /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)(import_jsx_runtime3.Fragment, { children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "sectary-kv", children: [
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "sectary-muted", children: t("model.current") }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "sectary-mono", children: selectionLabel(t, catalog.current) })
      ] }),
      catalog.default !== void 0 && /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "sectary-kv", children: [
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "sectary-muted", children: t("model.defaultLabel") }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "sectary-mono", children: selectionLabel(t, catalog.default) })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { className: "sectary-hint", children: t("model.globalHint") }),
      providers.length === 0 && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { className: "sectary-hint", children: t("model.noProviders") }),
      providers.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("form", { className: "sectary-form", onSubmit: (event) => void save(event), children: [
        /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "sectary-grid-2", children: [
          /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("label", { className: "sectary-field", children: [
            /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "sectary-label", children: t("model.provider") }),
            /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("select", { className: "sectary-select sectary-model-select", "aria-label": t("model.provider"), value: providerId, onChange: (event) => changeProvider(event.target.value), disabled: !editable, children: [
              providerId !== "" && !providers.some((item) => item.id === providerId) && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("option", { value: providerId, children: providerId }),
              providers.map((provider) => /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("option", { value: provider.id, children: provider.name }, provider.id))
            ] }),
            selectedProvider?.unavailable === true && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "sectary-warning", children: t("model.providerUnavailable") })
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("label", { className: "sectary-field", children: [
            /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "sectary-label", children: t("model.model") }),
            /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("select", { className: "sectary-select sectary-model-select", "aria-label": t("model.model"), value: modelId, onChange: (event) => changeModel(event.target.value), disabled: !editable || selectedProvider === void 0 || selectedProvider.models.length === 0, children: [
              modelId !== "" && selectedModel === void 0 && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("option", { value: modelId, children: modelId }),
              selectedProvider?.models.map((model) => /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("option", { value: model.id, children: model.name === model.id ? model.name : `${model.name} (${model.id})` }, model.id))
            ] })
          ] })
        ] }),
        selectedProvider !== void 0 && selectedProvider.models.length === 0 && selectedProvider.unavailable !== true && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { className: "sectary-hint", children: t("model.noModels") }),
        selectedModel?.description !== void 0 && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { className: "sectary-hint", children: selectedModel.description }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "sectary-field", children: [
          reasoning !== void 0 && efforts.length > 0 ? /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("label", { className: "sectary-field", children: [
            /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "sectary-label", children: t("model.reasoning") }),
            /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("select", { className: "sectary-select sectary-model-select", "aria-label": t("model.reasoning"), value: effort, onChange: (event) => setEffort(event.target.value), disabled: !editable, children: [
              /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("option", { value: "", children: t("model.followDefaultEffort") }),
              effort !== "" && !efforts.some((item) => item.id === effort) && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("option", { value: effort, children: effort }),
              efforts.map((item) => /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("option", { value: item.id, children: item.name }, item.id))
            ] })
          ] }) : /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)(import_jsx_runtime3.Fragment, { children: [
            /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "sectary-label", children: t("model.reasoning") }),
            /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { className: "sectary-hint", children: selectedModel?.reasoningUnavailable === true ? t("model.reasoningUnavailable") : t("model.noReasoning") })
          ] }),
          reasoning !== void 0 && defaultEffortLabel !== void 0 && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "sectary-hint", children: t("model.defaultEffort", { effort: defaultEffortLabel }) })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "sectary-row sectary-row-between sectary-row-wrap", children: [
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "sectary-muted sectary-small", children: dirty ? t("model.unsaved") : t("model.clean") }),
          /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "sectary-actions", children: [
            /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("button", { type: "button", className: "sectary-btn sectary-btn-ghost", onClick: reload, disabled: !online || loading || saving, children: t("model.reload") }),
            /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("button", { type: "submit", className: "sectary-btn sectary-btn-primary", disabled: !editable || !hasSelection || !dirty, children: saving ? t("model.saving") : t("model.save") })
          ] })
        ] })
      ] })
    ] })
  ] }) });
}

// client/locales.ts
var NS = "sectary";
var en = {
  "app.title": "Sectary",
  "app.subtitle": "Personal secretary",
  "nav.conversation": "Conversation",
  "nav.interactions": "Interactions",
  "nav.tasks": "Tasks",
  "nav.schedules": "Schedules",
  "nav.soul": "SOUL",
  "nav.model": "Model",
  "nav.api": "API",
  "nav.status": "Status",
  "conn.connected": "Connected",
  "conn.connecting": "Connecting…",
  "conn.disconnected": "Disconnected",
  "conn.live": "Live",
  "conn.retrying": "Reconnecting…",
  "conn.idle": "Idle",
  "notice.offline": "Disconnected from DSH. Waiting to reconnect…",
  "notice.eventsRetrying": "Live updates interrupted. Reconnecting…",
  "state.loading": "Loading…",
  "state.placeholder": "Sectary is starting.",
  "common.loading": "Loading…",
  "common.refresh": "Refresh",
  "common.retry": "Retry",
  "common.cancel": "Cancel",
  "common.close": "Close",
  "common.save": "Save",
  "common.saving": "Saving…",
  "common.delete": "Delete",
  "common.edit": "Edit",
  "common.view": "View",
  "common.hide": "Hide",
  "common.send": "Send",
  "common.copy": "Copy",
  "common.copied": "Copied",
  "common.dismiss": "Dismiss",
  "common.optional": "Optional",
  "common.none": "None",
  "error.generic": "The operation failed.",
  "error.transport": "Connection to Sectary failed.",
  "error.coreUnavailable": "The Sectary core is unavailable.",
  "error.invalidInput": "Invalid input",
  "error.notFound": "Not found",
  "error.scheduleConflict": "The schedule changed since it was read. The latest version was reloaded; review it and try again.",
  "error.scheduleNotFound": "The schedule no longer exists.",
  "error.forbidden": "Not authorized.",
  "error.unavailable": "Sectary is temporarily unavailable.",
  "error.internal": "Internal Sectary error.",
  "status.title": "Status",
  "status.core": "Core",
  "status.connection": "Connection",
  "status.version": "Version",
  "status.preset": "Preset",
  "status.cwd": "Directory",
  "status.session": "Core session",
  "status.apiBase": "API base path",
  "status.soul": "SOUL",
  "status.state.starting": "Starting",
  "status.state.ready": "Ready",
  "status.state.unavailable": "Unavailable",
  "status.started": "Sectary is starting.",
  "status.unavailableTitle": "Sectary core is unavailable",
  "status.unavailableHint": "The internal secretary session could not run. Review the error and reset the core if needed.",
  "status.reset": "Reset core",
  "status.resetConfirmTitle": "Reset the internal core session?",
  "status.resetConfirmText": "This clears the secretary's conversation history and pending interactions and creates a fresh internal session.",
  "status.resetConfirmAction": "Confirm reset",
  "status.resetting": "Resetting core…",
  "status.resetDone": "Core session reset.",
  "status.loadError": "Unable to read status",
  "conv.emptyTitle": "Start a conversation",
  "conv.emptyHint": "Ask Sectary to plan, delegate, or keep track of something.",
  "conv.placeholder": "Write a message to Sectary…",
  "conv.send": "Send",
  "conv.sending": "Sending…",
  "conv.stop": "Stop",
  "conv.stopping": "Stopping…",
  "conv.running": "Secretary is working",
  "conv.modeLabel": "Delivery",
  "conv.mode.followup": "Follow-up",
  "conv.mode.steer": "Steer",
  "conv.you": "You",
  "conv.assistant": "Sectary",
  "conv.tool": "Tool",
  "conv.streaming": "Streaming",
  "conv.loadOlder": "Load earlier messages",
  "conv.loadingOlder": "Loading earlier messages…",
  "conv.cancelled": "Cancelled.",
  "conv.nothingToCancel": "Nothing was running.",
  "conv.coreUnavailableHint": "Conversation is disabled until the core is ready.",
  "conv.offlineHint": "Reconnect to send messages.",
  "conv.toolStatus.running": "Running",
  "conv.toolStatus.done": "Done",
  "conv.toolStatus.error": "Failed",
  "interactions.title": "Pending interactions",
  "interactions.none": "No pending interactions.",
  "interactions.approval": "Approval request",
  "interactions.question": "Question",
  "interactions.tool": "Tool",
  "interactions.reason": "Reason",
  "interactions.detail": "Details",
  "interactions.allow": "Allow",
  "interactions.reject": "Reject",
  "interactions.submit": "Submit answer",
  "interactions.submitting": "Submitting…",
  "interactions.stale": "This interaction is no longer pending.",
  "interactions.customPlaceholder": "Type a custom answer…",
  "interactions.selectHint": "Select one",
  "interactions.selectManyHint": "Select one or more",
  "interactions.required": "Choose or enter an answer for every question.",
  "interactions.answerError": "Unable to submit the answer",
  "tasks.title": "Tasks",
  "tasks.dispatchTitle": "Dispatch a task",
  "tasks.titleLabel": "Title",
  "tasks.titlePlaceholder": "What should this task accomplish?",
  "tasks.instructionLabel": "Instruction",
  "tasks.instructionPlaceholder": "Describe the outcome, constraints, and context for the worker…",
  "tasks.workspaceLabel": "Workspace",
  "tasks.defaultWorkspace": "Default location",
  "tasks.cwdLabel": "Directory path",
  "tasks.cwdPlaceholder": "Optional absolute path",
  "tasks.presetLabel": "Agent preset",
  "tasks.presetPlaceholder": "Optional preset name",
  "tasks.advanced": "More options",
  "tasks.dispatch": "Dispatch",
  "tasks.dispatching": "Dispatching…",
  "tasks.dispatched": "Task dispatched.",
  "tasks.titleRequired": "Enter a task title.",
  "tasks.titleTooLong": "Title must be at most 120 characters.",
  "tasks.instructionRequired": "Enter an instruction.",
  "tasks.workspaceLoadError": "Unable to load workspaces",
  "tasks.listTitle": "Task list",
  "tasks.empty": "No tasks yet.",
  "tasks.loading": "Loading tasks…",
  "tasks.loadError": "Unable to load tasks",
  "tasks.count": "{count} tasks",
  "tasks.status.pending_dispatch": "Pending",
  "tasks.status.running": "Running",
  "tasks.status.waiting_interaction": "Waiting for input",
  "tasks.status.completed": "Completed",
  "tasks.status.failed": "Failed",
  "tasks.status.cancelled": "Cancelled",
  "tasks.status.orphaned": "Orphaned",
  "tasks.createdAt": "Created",
  "tasks.updatedAt": "Updated",
  "tasks.worker": "Worker session",
  "tasks.instruction": "Instruction",
  "tasks.lastReply": "Last reply",
  "tasks.error": "Error",
  "tasks.pendingInteraction": "This worker is waiting for input. Open its worker session to respond.",
  "tasks.openSession": "Open worker session",
  "tasks.followupTitle": "Message this task",
  "tasks.messagePlaceholder": "Send a follow-up or steer the worker…",
  "tasks.modeFollowup": "Follow-up",
  "tasks.modeSteer": "Steer",
  "tasks.sendMessage": "Send message",
  "tasks.sendingMessage": "Sending…",
  "tasks.messageSent": "Message delivered.",
  "tasks.cancelTask": "Cancel task",
  "tasks.cancelConfirm": "Cancel this task?",
  "tasks.cancelConfirmAction": "Confirm cancel",
  "tasks.cancelling": "Cancelling…",
  "tasks.cancelledTask": "Task cancelled.",
  "tasks.cancelNotActive": "The task was already finished.",
  "tasks.detailTitle": "Task details",
  "tasks.noSelection": "Select a task to view details.",
  "tasks.view": "View",
  "tasks.hide": "Hide details",
  "tasks.refresh": "Refresh tasks",
  "tasks.detailError": "Unable to load task details",
  "schedules.title": "Schedules",
  "schedules.createTitle": "New schedule",
  "schedules.editTitle": "Edit schedule",
  "schedules.titleLabel": "Title",
  "schedules.titlePlaceholder": "Schedule name",
  "schedules.promptLabel": "Prompt",
  "schedules.promptPlaceholder": "What should Sectary do when this schedule runs?",
  "schedules.rruleLabel": "Recurrence rule",
  "schedules.rrulePlaceholder": "RRULE:FREQ=DAILY;BYHOUR=9;BYMINUTE=0",
  "schedules.create": "Create schedule",
  "schedules.creating": "Creating…",
  "schedules.created": "Schedule created.",
  "schedules.edit": "Edit",
  "schedules.save": "Save changes",
  "schedules.saving": "Saving…",
  "schedules.updated": "Schedule updated.",
  "schedules.cancelEdit": "Cancel editing",
  "schedules.run": "Run now",
  "schedules.runQueued": "Schedule run queued.",
  "schedules.pause": "Pause",
  "schedules.resume": "Resume",
  "schedules.paused": "Schedule paused.",
  "schedules.resumed": "Schedule resumed.",
  "schedules.delete": "Delete",
  "schedules.deleteConfirm": "Delete this schedule?",
  "schedules.deleteConfirmAction": "Confirm delete",
  "schedules.deleted": "Schedule deleted.",
  "schedules.listTitle": "Schedules",
  "schedules.empty": "No schedules yet.",
  "schedules.loading": "Loading schedules…",
  "schedules.loadError": "Unable to load schedules",
  "schedules.nextAt": "Next run",
  "schedules.status.active": "Active",
  "schedules.status.paused": "Paused",
  "schedules.status.ended": "Ended",
  "schedules.reload": "Reload",
  "schedules.titleRequired": "Enter a schedule title.",
  "schedules.promptRequired": "Enter a prompt for the schedule.",
  "schedules.rruleRequired": "Enter a recurrence rule.",
  "schedules.noChanges": "No changes to save.",
  "schedules.actionError": "The schedule action failed",
  "soul.title": "SOUL",
  "soul.editorLabel": "SOUL content",
  "soul.loading": "Loading SOUL…",
  "soul.loadError": "Unable to load SOUL",
  "soul.save": "Save",
  "soul.saving": "Saving…",
  "soul.saved": "SOUL saved.",
  "soul.saveError": "Unable to save SOUL",
  "soul.reset": "Reset to default",
  "soul.resetting": "Resetting…",
  "soul.resetConfirm": "Reset SOUL to the default content?",
  "soul.resetConfirmAction": "Confirm reset",
  "soul.resetDone": "SOUL reset to default.",
  "soul.resetError": "Unable to reset SOUL",
  "soul.reload": "Reload",
  "soul.bytes": "{bytes} / {max} bytes",
  "soul.bytesOver": "{bytes} / {max} bytes — over limit",
  "soul.exists": "File present",
  "soul.missing": "File missing",
  "soul.unsaved": "Unsaved changes",
  "soul.clean": "Saved",
  "soul.overLimit": "SOUL exceeds the size limit.",
  "soul.path": "Location",
  "soul.stateError": "File error",
  "soul.stale": "SOUL changed on the server. Reload it or save to overwrite.",
  "tokens.title": "API tokens",
  "tokens.basePath": "API base path",
  "tokens.createTitle": "Create a token",
  "tokens.labelLabel": "Name",
  "tokens.labelPlaceholder": "e.g. Home automation",
  "tokens.scopesLabel": "Scopes",
  "tokens.scope.read": "Read",
  "tokens.scope.write": "Write",
  "tokens.create": "Create token",
  "tokens.creating": "Creating…",
  "tokens.labelRequired": "Enter a token name.",
  "tokens.scopesRequired": "Select at least one scope.",
  "tokens.tokenReady": "New token",
  "tokens.tokenOnce": "Copy this token now. It will not be shown again.",
  "tokens.copy": "Copy token",
  "tokens.listTitle": "Existing tokens",
  "tokens.empty": "No API tokens yet.",
  "tokens.loading": "Loading tokens…",
  "tokens.loadError": "Unable to load tokens",
  "tokens.prefix": "Prefix",
  "tokens.createdAt": "Created",
  "tokens.lastUsedAt": "Last used",
  "tokens.never": "Never",
  "tokens.revoke": "Revoke",
  "tokens.revokeConfirm": "Revoke this token?",
  "tokens.revokeConfirmAction": "Confirm revoke",
  "tokens.revoking": "Revoking…",
  "tokens.revoked": "Token revoked.",
  "tokens.copyFailed": "Unable to copy automatically. Select and copy the token manually.",
  "model.title": "Model & reasoning",
  "model.intro": "Choose the provider, model, and reasoning effort Sectary uses for its replies.",
  "model.current": "Current selection",
  "model.currentNone": "No model selected",
  "model.defaultLabel": "Workspace default",
  "model.provider": "Provider",
  "model.model": "Model",
  "model.reasoning": "Reasoning effort",
  "model.followDefaultEffort": "Follow provider default",
  "model.defaultEffort": "Provider default: {effort}",
  "model.noReasoning": "This model does not expose selectable reasoning efforts.",
  "model.reasoningUnavailable": "Unable to read the reasoning capabilities for this model. You can still save a choice without an explicit reasoning effort.",
  "model.unavailableHint": "Sectary is not ready. Model settings are read-only until its internal session is available.",
  "model.loading": "Loading models…",
  "model.noProviders": "No model providers are registered in this deployment.",
  "model.noModels": "This provider lists no selectable models.",
  "model.providerUnavailable": "The model catalog for this provider is temporarily unavailable.",
  "model.selectRequired": "Choose a provider and a model first.",
  "model.saved": "Model settings saved.",
  "model.globalHint": "Settings apply only to Sectary’s internal session and do not change the workspace default model.",
  "model.reload": "Reload",
  "model.save": "Save model settings",
  "model.saving": "Saving…",
  "model.unsaved": "Unsaved changes",
  "model.clean": "Matches the current selection"
};
var zh = {
  "app.title": "Sectary",
  "app.subtitle": "私人秘书",
  "nav.conversation": "对话",
  "nav.interactions": "交互",
  "nav.tasks": "任务",
  "nav.schedules": "计划",
  "nav.soul": "SOUL",
  "nav.model": "模型",
  "nav.api": "API",
  "nav.status": "状态",
  "conn.connected": "已连接",
  "conn.connecting": "连接中…",
  "conn.disconnected": "连接已断开",
  "conn.live": "实时",
  "conn.retrying": "正在重连…",
  "conn.idle": "空闲",
  "notice.offline": "已与 DSH 断开连接，等待重新连接…",
  "notice.eventsRetrying": "实时更新中断，正在重连…",
  "state.loading": "加载中…",
  "state.placeholder": "Sectary 正在启动。",
  "common.loading": "加载中…",
  "common.refresh": "刷新",
  "common.retry": "重试",
  "common.cancel": "取消",
  "common.close": "关闭",
  "common.save": "保存",
  "common.saving": "保存中…",
  "common.delete": "删除",
  "common.edit": "编辑",
  "common.view": "查看",
  "common.hide": "收起",
  "common.send": "发送",
  "common.copy": "复制",
  "common.copied": "已复制",
  "common.dismiss": "关闭",
  "common.optional": "可选",
  "common.none": "无",
  "error.generic": "操作失败。",
  "error.transport": "与 Sectary 的连接失败。",
  "error.coreUnavailable": "Sectary 核心不可用。",
  "error.invalidInput": "输入无效",
  "error.notFound": "未找到",
  "error.scheduleConflict": "计划在读取后已被修改。已重新加载最新内容，请检查后重试。",
  "error.scheduleNotFound": "该计划已不存在。",
  "error.forbidden": "没有权限。",
  "error.unavailable": "Sectary 暂时不可用。",
  "error.internal": "Sectary 内部错误。",
  "status.title": "状态",
  "status.core": "核心",
  "status.connection": "连接",
  "status.version": "版本",
  "status.preset": "预设",
  "status.cwd": "目录",
  "status.session": "核心会话",
  "status.apiBase": "API 基础路径",
  "status.soul": "SOUL",
  "status.state.starting": "启动中",
  "status.state.ready": "就绪",
  "status.state.unavailable": "不可用",
  "status.started": "Sectary 正在启动。",
  "status.unavailableTitle": "Sectary 核心不可用",
  "status.unavailableHint": "内部秘书会话无法运行。请查看错误，必要时重置核心。",
  "status.reset": "重置核心",
  "status.resetConfirmTitle": "重置内部核心会话？",
  "status.resetConfirmText": "此操作会清空秘书的对话记录和待处理交互，并创建新的内部会话。",
  "status.resetConfirmAction": "确认重置",
  "status.resetting": "正在重置核心…",
  "status.resetDone": "核心会话已重置。",
  "status.loadError": "无法读取状态",
  "conv.emptyTitle": "开始对话",
  "conv.emptyHint": "让 Sectary 帮你规划、派发任务或记录事项。",
  "conv.placeholder": "给 Sectary 留言…",
  "conv.send": "发送",
  "conv.sending": "发送中…",
  "conv.stop": "停止",
  "conv.stopping": "正在停止…",
  "conv.running": "秘书正在处理",
  "conv.modeLabel": "发送方式",
  "conv.mode.followup": "后续消息",
  "conv.mode.steer": "插入引导",
  "conv.you": "你",
  "conv.assistant": "Sectary",
  "conv.tool": "工具",
  "conv.streaming": "生成中",
  "conv.loadOlder": "加载更早消息",
  "conv.loadingOlder": "正在加载更早消息…",
  "conv.cancelled": "已取消。",
  "conv.nothingToCancel": "当前没有运行中的任务。",
  "conv.coreUnavailableHint": "核心就绪前无法对话。",
  "conv.offlineHint": "重新连接后才能发送消息。",
  "conv.toolStatus.running": "运行中",
  "conv.toolStatus.done": "完成",
  "conv.toolStatus.error": "失败",
  "interactions.title": "待处理交互",
  "interactions.none": "没有待处理的交互。",
  "interactions.approval": "审批请求",
  "interactions.question": "提问",
  "interactions.tool": "工具",
  "interactions.reason": "原因",
  "interactions.detail": "详情",
  "interactions.allow": "允许",
  "interactions.reject": "拒绝",
  "interactions.submit": "提交回答",
  "interactions.submitting": "提交中…",
  "interactions.stale": "该交互已失效。",
  "interactions.customPlaceholder": "输入自定义回答…",
  "interactions.selectHint": "选择一项",
  "interactions.selectManyHint": "选择一项或多项",
  "interactions.required": "请为每个问题选择或输入回答。",
  "interactions.answerError": "无法提交回答",
  "tasks.title": "任务",
  "tasks.dispatchTitle": "派发任务",
  "tasks.titleLabel": "标题",
  "tasks.titlePlaceholder": "任务要完成什么？",
  "tasks.instructionLabel": "指令",
  "tasks.instructionPlaceholder": "说明预期结果、约束和上下文…",
  "tasks.workspaceLabel": "工作区",
  "tasks.defaultWorkspace": "默认位置",
  "tasks.cwdLabel": "目录路径",
  "tasks.cwdPlaceholder": "可选绝对路径",
  "tasks.presetLabel": "Agent 预设",
  "tasks.presetPlaceholder": "可选预设名称",
  "tasks.advanced": "更多选项",
  "tasks.dispatch": "派发",
  "tasks.dispatching": "派发中…",
  "tasks.dispatched": "任务已派发。",
  "tasks.titleRequired": "请输入任务标题。",
  "tasks.titleTooLong": "标题最多 120 个字符。",
  "tasks.instructionRequired": "请输入指令。",
  "tasks.workspaceLoadError": "无法加载工作区",
  "tasks.listTitle": "任务列表",
  "tasks.empty": "还没有任务。",
  "tasks.loading": "加载任务中…",
  "tasks.loadError": "无法加载任务",
  "tasks.count": "{count} 个任务",
  "tasks.status.pending_dispatch": "待派发",
  "tasks.status.running": "运行中",
  "tasks.status.waiting_interaction": "等待交互",
  "tasks.status.completed": "已完成",
  "tasks.status.failed": "失败",
  "tasks.status.cancelled": "已取消",
  "tasks.status.orphaned": "已失联",
  "tasks.createdAt": "创建时间",
  "tasks.updatedAt": "更新时间",
  "tasks.worker": "工作会话",
  "tasks.instruction": "指令",
  "tasks.lastReply": "最近回复",
  "tasks.error": "错误",
  "tasks.pendingInteraction": "该工作会话正在等待输入，请打开工作会话处理。",
  "tasks.openSession": "打开工作会话",
  "tasks.followupTitle": "给任务续发消息",
  "tasks.messagePlaceholder": "向工作会话续发或插入引导…",
  "tasks.modeFollowup": "后续消息",
  "tasks.modeSteer": "插入引导",
  "tasks.sendMessage": "发送消息",
  "tasks.sendingMessage": "发送中…",
  "tasks.messageSent": "消息已送达。",
  "tasks.cancelTask": "取消任务",
  "tasks.cancelConfirm": "取消此任务？",
  "tasks.cancelConfirmAction": "确认取消",
  "tasks.cancelling": "取消中…",
  "tasks.cancelledTask": "任务已取消。",
  "tasks.cancelNotActive": "任务已经结束。",
  "tasks.detailTitle": "任务详情",
  "tasks.noSelection": "选择一个任务查看详情。",
  "tasks.view": "查看",
  "tasks.hide": "收起详情",
  "tasks.refresh": "刷新任务",
  "tasks.detailError": "无法加载任务详情",
  "schedules.title": "计划",
  "schedules.createTitle": "新建计划",
  "schedules.editTitle": "编辑计划",
  "schedules.titleLabel": "标题",
  "schedules.titlePlaceholder": "计划名称",
  "schedules.promptLabel": "提示词",
  "schedules.promptPlaceholder": "计划触发时希望 Sectary 做什么？",
  "schedules.rruleLabel": "重复规则",
  "schedules.rrulePlaceholder": "RRULE:FREQ=DAILY;BYHOUR=9;BYMINUTE=0",
  "schedules.create": "创建计划",
  "schedules.creating": "创建中…",
  "schedules.created": "计划已创建。",
  "schedules.edit": "编辑",
  "schedules.save": "保存更改",
  "schedules.saving": "保存中…",
  "schedules.updated": "计划已更新。",
  "schedules.cancelEdit": "取消编辑",
  "schedules.run": "立即运行",
  "schedules.runQueued": "计划已加入执行队列。",
  "schedules.pause": "暂停",
  "schedules.resume": "恢复",
  "schedules.paused": "计划已暂停。",
  "schedules.resumed": "计划已恢复。",
  "schedules.delete": "删除",
  "schedules.deleteConfirm": "删除此计划？",
  "schedules.deleteConfirmAction": "确认删除",
  "schedules.deleted": "计划已删除。",
  "schedules.listTitle": "计划列表",
  "schedules.empty": "还没有计划。",
  "schedules.loading": "加载计划中…",
  "schedules.loadError": "无法加载计划",
  "schedules.nextAt": "下次运行",
  "schedules.status.active": "运行中",
  "schedules.status.paused": "已暂停",
  "schedules.status.ended": "已结束",
  "schedules.reload": "重新加载",
  "schedules.titleRequired": "请输入计划标题。",
  "schedules.promptRequired": "请输入计划提示词。",
  "schedules.rruleRequired": "请输入重复规则。",
  "schedules.noChanges": "没有需要保存的更改。",
  "schedules.actionError": "计划操作失败",
  "soul.title": "SOUL",
  "soul.editorLabel": "SOUL 内容",
  "soul.loading": "加载 SOUL 中…",
  "soul.loadError": "无法加载 SOUL",
  "soul.save": "保存",
  "soul.saving": "保存中…",
  "soul.saved": "SOUL 已保存。",
  "soul.saveError": "无法保存 SOUL",
  "soul.reset": "恢复默认",
  "soul.resetting": "重置中…",
  "soul.resetConfirm": "将 SOUL 重置为默认内容？",
  "soul.resetConfirmAction": "确认重置",
  "soul.resetDone": "SOUL 已恢复默认。",
  "soul.resetError": "无法重置 SOUL",
  "soul.reload": "重新加载",
  "soul.bytes": "{bytes} / {max} 字节",
  "soul.bytesOver": "{bytes} / {max} 字节 — 超出限制",
  "soul.exists": "文件已存在",
  "soul.missing": "文件不存在",
  "soul.unsaved": "有未保存的更改",
  "soul.clean": "已保存",
  "soul.overLimit": "SOUL 超出大小限制。",
  "soul.path": "位置",
  "soul.stateError": "文件错误",
  "soul.stale": "服务器上的 SOUL 已更改。请重新加载，或保存以覆盖。",
  "tokens.title": "API 令牌",
  "tokens.basePath": "API 基础路径",
  "tokens.createTitle": "创建令牌",
  "tokens.labelLabel": "名称",
  "tokens.labelPlaceholder": "例如：家庭自动化",
  "tokens.scopesLabel": "权限",
  "tokens.scope.read": "只读",
  "tokens.scope.write": "读写",
  "tokens.create": "创建令牌",
  "tokens.creating": "创建中…",
  "tokens.labelRequired": "请输入令牌名称。",
  "tokens.scopesRequired": "请至少选择一项权限。",
  "tokens.tokenReady": "新令牌",
  "tokens.tokenOnce": "请立即复制此令牌，它不会再次显示。",
  "tokens.copy": "复制令牌",
  "tokens.listTitle": "已有令牌",
  "tokens.empty": "还没有 API 令牌。",
  "tokens.loading": "加载令牌中…",
  "tokens.loadError": "无法加载令牌",
  "tokens.prefix": "前缀",
  "tokens.createdAt": "创建时间",
  "tokens.lastUsedAt": "最近使用",
  "tokens.never": "从未",
  "tokens.revoke": "撤销",
  "tokens.revokeConfirm": "撤销此令牌？",
  "tokens.revokeConfirmAction": "确认撤销",
  "tokens.revoking": "撤销中…",
  "tokens.revoked": "令牌已撤销。",
  "tokens.copyFailed": "无法自动复制，请手动选择并复制令牌。",
  "model.title": "模型与推理强度",
  "model.intro": "选择 Sectary 回复时使用的提供方、模型和推理强度。",
  "model.current": "当前选择",
  "model.currentNone": "尚未选择模型",
  "model.defaultLabel": "工作区默认",
  "model.provider": "提供方",
  "model.model": "模型",
  "model.reasoning": "推理强度",
  "model.followDefaultEffort": "跟随提供方默认",
  "model.defaultEffort": "提供方默认：{effort}",
  "model.noReasoning": "该模型没有可选的推理强度。",
  "model.reasoningUnavailable": "无法读取该模型的推理能力，仍可保存不带显式推理强度的选择。",
  "model.unavailableHint": "Sectary 尚未就绪，内部会话可用前无法保存模型设置。",
  "model.loading": "正在加载模型…",
  "model.noProviders": "当前部署没有注册模型提供方。",
  "model.noModels": "该提供方未列出可选模型。",
  "model.providerUnavailable": "暂时无法读取该提供方的模型目录。",
  "model.selectRequired": "请先选择提供方和模型。",
  "model.saved": "模型设置已保存。",
  "model.globalHint": "此处只影响 Sectary 的内部会话，不会修改工作区默认模型。",
  "model.reload": "重新加载",
  "model.save": "保存模型设置",
  "model.saving": "正在保存…",
  "model.unsaved": "有未保存的更改",
  "model.clean": "已与当前选择同步"
};

// client/index.tsx
var import_jsx_runtime4 = require("react/jsx-runtime");
var TABS = [
  { id: "conversation", key: "nav.conversation" },
  { id: "interactions", key: "nav.interactions" },
  { id: "tasks", key: "nav.tasks" },
  { id: "schedules", key: "nav.schedules" },
  { id: "soul", key: "nav.soul" },
  { id: "model", key: "nav.model" },
  { id: "api", key: "nav.api" }
];
var SECTION_KEYS = ["status", "conversation", "interactions", "tasks", "schedules", "soul", "model", "tokens"];
var inject = ["slots", "locale", "connection", "uiWorkspace"];
function SectaryIcon({ size = 18 }) {
  return /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(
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
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("path", { d: "M5 5.5A2.5 2.5 0 0 1 7.5 3H18a2 2 0 0 1 2 2v13a3 3 0 0 1-3 3H7.5A2.5 2.5 0 0 1 5 18.5v-13Z" }),
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("path", { d: "M8.5 7.5h7M8.5 11h7M8.5 14.5h4.5" })
      ]
    }
  );
}
function SectaryPage({ t, bridge }) {
  const [phase, setPhase] = (0, import_react4.useState)(() => bridge.getConnectionState());
  const [tab, setTab] = (0, import_react4.useState)("conversation");
  const [rev, setRev] = (0, import_react4.useState)({ status: 0, conversation: 0, interactions: 0, tasks: 0, schedules: 0, soul: 0, model: 0, tokens: 0 });
  const [status, setStatus] = (0, import_react4.useState)(null);
  const [statusLoading, setStatusLoading] = (0, import_react4.useState)(true);
  const [statusError, setStatusError] = (0, import_react4.useState)("");
  const [resetting, setResetting] = (0, import_react4.useState)(false);
  const [interactions, setInteractions] = (0, import_react4.useState)([]);
  const [stream, setStream] = (0, import_react4.useState)(null);
  const [notice, setNotice] = (0, import_react4.useState)(null);
  const cursorRef = (0, import_react4.useRef)(void 0);
  const online = phase !== "disconnected" && phase !== "connecting";
  const shownPhase = phase ?? "connecting";
  (0, import_react4.useEffect)(() => bridge.subscribeConnectionState(() => setPhase(bridge.getConnectionState())), [bridge]);
  (0, import_react4.useEffect)(() => {
    if (notice === null) return;
    const timer = window.setTimeout(() => setNotice(null), 5500);
    return () => window.clearTimeout(timer);
  }, [notice]);
  const call = (0, import_react4.useCallback)(async (operation, payload, signal) => {
    const result = await bridge.rpcCall(operation, payload, signal);
    if (!result.ok) throw new RpcCallError(result.error.code, result.error.message);
    return result.value;
  }, [bridge]);
  const bump = (0, import_react4.useCallback)((sections) => {
    setRev((prev) => {
      const next = { ...prev };
      const targets = sections.length === 0 ? SECTION_KEYS : sections;
      let changed = false;
      for (const section of targets) {
        if (Object.prototype.hasOwnProperty.call(next, section)) {
          next[section] = (next[section] ?? 0) + 1;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, []);
  (0, import_react4.useEffect)(() => {
    if (!online) return;
    const abort = new AbortController();
    setStatusLoading(true);
    call("status.get", {}, abort.signal).then((value) => {
      if (abort.signal.aborted) return;
      setStatus(value);
      setStatusError("");
      setStatusLoading(false);
    }).catch((err) => {
      if (abort.signal.aborted || isAbort(err)) return;
      setStatusError(errorText(err, t));
      setStatusLoading(false);
    });
    return () => abort.abort();
  }, [online, rev.status, call, t]);
  (0, import_react4.useEffect)(() => {
    if (!online) return;
    const abort = new AbortController();
    call("interactions.list", {}, abort.signal).then((list) => {
      if (!abort.signal.aborted) setInteractions(list);
    }).catch(() => void 0);
    return () => abort.abort();
  }, [online, rev.interactions, call]);
  (0, import_react4.useEffect)(() => {
    if (!online) return;
    const abort = new AbortController();
    let stopped = false;
    let retryTimer;
    const wait = (ms) => new Promise((resolve) => {
      const done = () => {
        if (retryTimer !== void 0) window.clearTimeout(retryTimer);
        retryTimer = void 0;
        abort.signal.removeEventListener("abort", done);
        resolve();
      };
      retryTimer = window.setTimeout(done, ms);
      abort.signal.addEventListener("abort", done, { once: true });
    });
    const loop = async () => {
      while (!stopped && !abort.signal.aborted) {
        try {
          const payload = cursorRef.current === void 0 ? { timeoutMs: 25e3 } : { cursor: cursorRef.current, timeoutMs: 25e3 };
          const result = await call("events.poll", payload, abort.signal);
          if (stopped || abort.signal.aborted) return;
          cursorRef.current = result.cursor;
          if (result.reset) bump([]);
          for (const event of result.events) {
            if (event.type === "invalidate") {
              bump(event.sections);
            } else if (event.type === "conversation.delta") {
              setStream((previous) => ({
                ...event.turn === void 0 ? {} : { turn: event.turn },
                ...event.step === void 0 ? {} : { step: event.step },
                text: (event.reset === true ? "" : previous?.text ?? "") + event.text
              }));
            } else if (event.type === "interaction") {
              setInteractions((previous) => [...previous.filter((item) => item.id !== event.interaction.id), event.interaction]);
            } else if (event.type === "interaction.resolved") {
              setInteractions((previous) => previous.filter((item) => item.id !== event.interactionId));
            }
          }
        } catch (err) {
          if (stopped || abort.signal.aborted || isAbort(err)) return;
          await wait(1500);
        }
      }
    };
    void loop();
    return () => {
      stopped = true;
      abort.abort();
      if (retryTimer !== void 0) window.clearTimeout(retryTimer);
    };
  }, [online, call, bump]);
  const refreshStatus = (0, import_react4.useCallback)(() => bump(["status"]), [bump]);
  const refreshConversation = (0, import_react4.useCallback)(() => bump(["conversation"]), [bump]);
  const refreshInteractions = (0, import_react4.useCallback)(() => bump(["interactions", "conversation", "tasks"]), [bump]);
  const refreshTasks = (0, import_react4.useCallback)(() => bump(["tasks"]), [bump]);
  const refreshSchedules = (0, import_react4.useCallback)(() => bump(["schedules"]), [bump]);
  const refreshSoul = (0, import_react4.useCallback)(() => bump(["soul", "status"]), [bump]);
  const refreshModel = (0, import_react4.useCallback)(() => bump(["model", "status"]), [bump]);
  const refreshTokens = (0, import_react4.useCallback)(() => bump(["tokens"]), [bump]);
  const clearStream = (0, import_react4.useCallback)(() => setStream(null), []);
  const handleResolved = (0, import_react4.useCallback)((id) => setInteractions((previous) => previous.filter((item) => item.id !== id)), []);
  const openWorker = (0, import_react4.useCallback)((sessionId) => bridge.openWorkerSession(sessionId), [bridge]);
  const showNotice = (0, import_react4.useCallback)((text) => setNotice({ tone: "ok", text }), []);
  const resetCore = async () => {
    if (resetting || !online) return;
    if (!window.confirm(`${t("status.resetConfirmTitle")}

${t("status.resetConfirmText")}`)) return;
    setResetting(true);
    setStatusError("");
    try {
      const value = await call("core.reset", {});
      setStatus(value);
      setStream(null);
      setInteractions([]);
      setTab("conversation");
      bump([]);
      setNotice({ tone: "ok", text: t("status.resetDone") });
    } catch (err) {
      setStatusError(errorText(err, t));
    } finally {
      setResetting(false);
    }
  };
  const ready = status?.state === "ready";
  const stateName = status?.state ?? "starting";
  const stateLabel = t(`status.state.${stateName}`);
  return /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("section", { className: "sectary-root", "aria-label": t("app.title"), children: [
    /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("header", { className: "sectary-header", children: [
      /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "sectary-brand", children: [
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("div", { className: "sectary-logo", "aria-hidden": "true", children: /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(SectaryIcon, { size: 20 }) }),
        /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { children: [
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("h1", { className: "sectary-title", children: t("app.title") }),
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("p", { className: "sectary-subtitle", children: t("app.subtitle") })
        ] })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "sectary-header-meta", children: [
        /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("span", { className: `sectary-pill sectary-pill-state is-${stateName}`, title: t("status.core"), children: [
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "sectary-dot", "aria-hidden": "true" }),
          stateLabel
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: `sectary-pill is-conn-${shownPhase}`, title: t("status.connection"), children: t(`conn.${shownPhase}`) }),
        status !== null && /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("span", { className: "sectary-version", children: [
          "v",
          status.version
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("button", { type: "button", className: "sectary-btn sectary-btn-ghost sectary-btn-small", onClick: () => void resetCore(), disabled: !online || resetting, title: t("status.reset"), children: resetting ? t("status.resetting") : t("status.reset") })
      ] })
    ] }),
    !online && /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("div", { className: "sectary-banner sectary-banner-warn", role: "status", children: t("notice.offline") }),
    online && statusLoading && status === null && /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("div", { className: "sectary-banner", role: "status", children: t("state.loading") }),
    online && statusError !== "" && /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "sectary-banner sectary-banner-error", role: "alert", children: [
      /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("span", { children: [
        t("status.loadError"),
        ": ",
        statusError
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("button", { type: "button", className: "sectary-btn sectary-btn-ghost sectary-btn-small", onClick: refreshStatus, children: t("common.retry") })
    ] }),
    status?.state === "unavailable" && /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("section", { className: "sectary-banner sectary-banner-error sectary-unavailable", role: "alert", children: [
      /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { children: [
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("strong", { children: t("status.unavailableTitle") }),
        /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("p", { children: [
          t("status.unavailableHint"),
          status.error !== void 0 ? ` ${status.error}.` : ""
        ] })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("button", { type: "button", className: "sectary-btn sectary-btn-danger", onClick: () => void resetCore(), disabled: !online || resetting, children: resetting ? t("status.resetting") : t("status.resetConfirmAction") })
    ] }),
    status !== null && /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("details", { className: "sectary-details", children: [
      /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("summary", { children: t("status.title") }),
      /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("dl", { className: "sectary-dl", children: [
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("dt", { children: t("status.version") }),
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("dd", { children: status.version }),
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("dt", { children: t("status.preset") }),
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("dd", { children: status.preset }),
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("dt", { children: t("status.core") }),
        /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("dd", { children: [
          stateLabel,
          status.sessionId !== void 0 ? ` · ${status.sessionId}` : ""
        ] }),
        status.cwd !== void 0 && /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(import_jsx_runtime4.Fragment, { children: [
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("dt", { children: t("status.cwd") }),
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("dd", { children: /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("code", { className: "sectary-code", children: status.cwd }) })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("dt", { children: t("status.apiBase") }),
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("dd", { children: /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("code", { className: "sectary-code", children: status.apiBasePath }) }),
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("dt", { children: t("status.soul") }),
        /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("dd", { children: [
          status.soul.exists ? t("soul.exists") : t("soul.missing"),
          " · ",
          t("soul.bytes", { bytes: status.soul.bytes, max: SECTARY_SOUL_MAX_BYTES })
        ] })
      ] })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("nav", { className: "sectary-tabs", role: "tablist", "aria-label": t("app.title"), children: TABS.map((item) => /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("button", { type: "button", role: "tab", "aria-selected": tab === item.id, className: `sectary-tab${tab === item.id ? " is-active" : ""}`, onClick: () => setTab(item.id), children: [
      t(item.key),
      item.id === "interactions" && interactions.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "sectary-tab-count", children: interactions.length })
    ] }, item.id)) }),
    /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("main", { className: "sectary-content", role: "tabpanel", children: [
      tab === "conversation" && /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
        ConversationPanel,
        {
          call,
          t,
          online,
          available: ready,
          revision: rev.conversation ?? 0,
          stream,
          onStreamClear: clearStream,
          onRefresh: refreshConversation,
          interactions,
          onInteractionResolved: handleResolved,
          onInteractionRefresh: refreshInteractions
        }
      ),
      tab === "interactions" && /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("div", { className: "sectary-panel", children: /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(InteractionsPanel, { interactions, call, t, onResolved: handleResolved, onRefresh: refreshInteractions }) }),
      tab === "tasks" && /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(TasksPanel, { call, t, online, revision: rev.tasks ?? 0, onNotice: showNotice, onRefresh: refreshTasks, onOpenWorker: openWorker }),
      tab === "schedules" && /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(SchedulesPanel, { call, t, online, available: ready, revision: rev.schedules ?? 0, onNotice: showNotice, onRefresh: refreshSchedules }),
      tab === "soul" && /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(SoulPanel, { call, t, online, revision: rev.soul ?? 0, onNotice: showNotice, onRefresh: refreshSoul }),
      tab === "model" && /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(ModelPanel, { call, t, online, available: ready, revision: rev.model ?? 0, onNotice: showNotice, onRefresh: refreshModel }),
      tab === "api" && /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(ApiPanel, { call, t, online, revision: rev.tokens ?? 0, onNotice: showNotice, onRefresh: refreshTokens })
    ] }),
    notice !== null && /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: `sectary-toast sectary-toast-${notice.tone}`, role: "status", children: [
      /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { children: notice.text }),
      /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("button", { type: "button", className: "sectary-toast-close", "aria-label": t("common.dismiss"), onClick: () => setNotice(null), children: "×" })
    ] })
  ] });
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
      'client/styles.css': { text: () => ".sectary-root {\n  --s-bg: var(--dsw-alias-bg-base, #ffffff);\n  --s-panel: var(--dsw-alias-bg-layer-1, #f8fafc);\n  --s-text: var(--dsw-alias-label-primary, #0f172a);\n  --s-muted: var(--dsw-alias-label-secondary, #64748b);\n  --s-border: var(--dsw-alias-border-l2, rgba(148, 163, 184, 0.3));\n  --s-accent: var(--dsw-alias-brand-primary, #2563eb);\n  --s-accent-soft: color-mix(in srgb, var(--s-accent) 12%, transparent);\n  --s-on-accent: var(--dsw-alias-label-primary-foreground, #ffffff);\n  --s-danger: var(--dsw-alias-state-error-primary, #dc2626);\n  --s-success: var(--dsw-alias-state-success-primary, #16a34a);\n  --s-warn: var(--dsw-alias-state-warn-primary, #d97706);\n  --s-danger-text: color-mix(in srgb, var(--s-danger) 50%, var(--s-text));\n  --s-success-text: color-mix(in srgb, var(--s-success) 50%, var(--s-text));\n  --s-warn-text: color-mix(in srgb, var(--s-warn) 50%, var(--s-text));\n  position: relative;\n  box-sizing: border-box;\n  display: flex;\n  flex-direction: column;\n  width: 100%;\n  height: 100%;\n  min-height: 0;\n  padding: 0 24px 20px;\n  overflow: hidden;\n  background: var(--s-bg);\n  color: var(--s-text);\n  font-family: inherit;\n  font-size: 14px;\n  line-height: 1.5;\n}\n.sectary-root *, .sectary-root *::before, .sectary-root *::after { box-sizing: border-box; }\n.sectary-root :where(button, input, textarea, select) { font: inherit; color: inherit; }\n.sectary-root :where(button) { background: transparent; }\n.sectary-root button { cursor: pointer; }\n.sectary-root button:disabled { cursor: not-allowed; }\n.sectary-root :focus-visible { outline: 2px solid var(--s-accent); outline-offset: 2px; }\n.sectary-header { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px 18px; padding: 18px 0 10px; flex-shrink: 0; }\n.sectary-brand { display: flex; align-items: center; gap: 12px; min-width: 0; }\n.sectary-logo { display: inline-flex; align-items: center; justify-content: center; width: 38px; height: 38px; border-radius: 11px; background: var(--s-accent); color: var(--s-on-accent); flex-shrink: 0; }\n.sectary-title { margin: 0; font-size: 18px; font-weight: 650; letter-spacing: 0.01em; line-height: 1.25; }\n.sectary-subtitle { margin: 2px 0 0; font-size: 12px; color: var(--s-muted); }\n.sectary-header-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }\n.sectary-version { font-size: 12px; color: var(--s-muted); }\n.sectary-pill { display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px; border-radius: 999px; border: 1px solid var(--s-border); background: var(--s-panel); font-size: 12px; font-weight: 500; line-height: 1.4; white-space: nowrap; }\n.sectary-dot { display: inline-block; width: 7px; height: 7px; border-radius: 50%; background: var(--s-muted); flex-shrink: 0; }\n.sectary-pill-state.is-ready .sectary-dot, .sectary-pill.is-conn-connected .sectary-dot, .sectary-pill.is-ready .sectary-dot { background: var(--s-success); }\n.sectary-pill-state.is-starting .sectary-dot, .sectary-pill.is-conn-connecting .sectary-dot { background: var(--s-warn); }\n.sectary-pill-state.is-unavailable .sectary-dot, .sectary-pill.is-conn-disconnected .sectary-dot { background: var(--s-danger); }\n.sectary-details { flex-shrink: 0; margin: 2px 0 0; font-size: 12px; color: var(--s-muted); }\n.sectary-details summary { width: fit-content; cursor: pointer; padding: 2px 4px; border-radius: 5px; }\n.sectary-dl { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 4px 14px; margin: 8px 0 0; padding: 10px 12px; border: 1px solid var(--s-border); border-radius: 10px; background: var(--s-panel); }\n.sectary-dl dt { font-weight: 500; }\n.sectary-dl dd { margin: 0; overflow-wrap: anywhere; min-width: 0; }\n.sectary-banner { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px 14px; flex-shrink: 0; margin-top: 10px; padding: 10px 14px; border: 1px solid var(--s-border); border-radius: 10px; background: var(--s-panel); font-size: 13px; overflow-wrap: anywhere; }\n.sectary-banner p { margin: 4px 0 0; color: var(--s-muted); font-size: 12px; }\n.sectary-banner strong { font-weight: 600; }\n.sectary-banner-warn { border-color: color-mix(in srgb, var(--s-warn) 40%, var(--s-border)); background: color-mix(in srgb, var(--s-warn) 8%, var(--s-panel)); }\n.sectary-banner-error { border-color: color-mix(in srgb, var(--s-danger) 40%, var(--s-border)); background: color-mix(in srgb, var(--s-danger) 8%, var(--s-panel)); }\n.sectary-unavailable { align-items: flex-start; }\n.sectary-tabs { display: flex; gap: 2px; flex-shrink: 0; margin-top: 10px; border-bottom: 1px solid var(--s-border); overflow-x: auto; scrollbar-width: thin; }\n.sectary-tab { display: inline-flex; align-items: center; gap: 4px; padding: 9px 14px; border: none; border-bottom: 2px solid transparent; border-radius: 8px 8px 0 0; background: transparent; color: var(--s-muted); font-size: 13px; font-weight: 500; white-space: nowrap; }\n.sectary-tab:hover { color: var(--s-text); background: var(--s-panel); }\n.sectary-tab.is-active { color: var(--s-text); border-bottom-color: var(--s-accent); background: var(--s-accent-soft); }\n.sectary-tab-count { display: inline-flex; align-items: center; justify-content: center; min-width: 18px; height: 18px; padding: 0 5px; border-radius: 999px; border: 1px solid color-mix(in srgb, var(--s-warn) 35%, var(--s-border)); background: color-mix(in srgb, var(--s-warn) 14%, var(--s-panel)); color: var(--s-warn-text); font-size: 11px; font-weight: 600; line-height: 1; }\n.sectary-content { flex: 1; min-height: 0; display: flex; flex-direction: column; padding-top: 14px; overflow: hidden; }\n.sectary-panel { flex: 1; min-height: 0; display: flex; flex-direction: column; gap: 12px; overflow-y: auto; padding: 2px 4px 12px 2px; }\n.sectary-conversation { flex: 1; min-height: 0; display: flex; flex-direction: column; gap: 10px; }\n.sectary-interactions { display: flex; flex-direction: column; gap: 12px; }\n.sectary-interactions-inline { display: flex; flex-direction: column; gap: 10px; flex-shrink: 0; max-height: 44%; overflow-y: auto; padding: 2px 4px 2px 2px; }\n.sectary-interactions-inline .sectary-card { flex-shrink: 0; }\n.sectary-section-head { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 8px; }\n.sectary-section-title { margin: 0 auto 0 0; font-size: 13px; font-weight: 600; letter-spacing: 0.01em; }\n.sectary-card .sectary-section-head .sectary-section-title, .sectary-card .sectary-section-title { margin-right: auto; }\n.sectary-card-title { margin: 0; font-size: 14px; font-weight: 600; overflow-wrap: anywhere; min-width: 0; }\n.sectary-row { display: flex; align-items: center; gap: 8px; min-width: 0; }\n.sectary-row-wrap { flex-wrap: wrap; }\n.sectary-row-between { justify-content: space-between; }\n.sectary-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }\n.sectary-actions-end { margin-left: auto; }\n.sectary-card { display: flex; flex-direction: column; gap: 10px; flex-shrink: 0; padding: 14px; border: 1px solid var(--s-border); border-radius: 12px; background: var(--s-panel); min-width: 0; }\n.sectary-card-accent { border-color: color-mix(in srgb, var(--s-accent) 55%, var(--s-border)); }\n.sectary-task.is-open { border-color: color-mix(in srgb, var(--s-accent) 45%, var(--s-border)); }\n.sectary-form { display: flex; flex-direction: column; gap: 10px; }\n.sectary-field { display: flex; flex-direction: column; gap: 4px; min-width: 0; }\n.sectary-label { font-size: 12px; font-weight: 500; color: var(--s-muted); }\n.sectary-fieldset { margin: 0; padding: 0; border: none; min-width: 0; display: flex; flex-direction: column; gap: 4px; }\n.sectary-fieldset legend { padding: 0; }\n.sectary-field-inline { display: inline-flex; align-items: center; gap: 6px; max-width: 100%; }\n.sectary-grid-2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }\n.sectary-check { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; cursor: pointer; }\n.sectary-check input { width: 15px; height: 15px; accent-color: var(--s-accent); }\n.sectary-input, .sectary-textarea, .sectary-select { width: 100%; min-width: 0; padding: 8px 10px; border: 1px solid var(--s-border); border-radius: 8px; background: var(--s-bg); color: var(--s-text); outline: none; transition: border-color 0.12s ease, box-shadow 0.12s ease; }\n.sectary-input:hover:not(:disabled), .sectary-textarea:hover:not(:disabled), .sectary-select:hover:not(:disabled) { border-color: color-mix(in srgb, var(--s-accent) 45%, var(--s-border)); }\n.sectary-input:focus, .sectary-textarea:focus, .sectary-select:focus { border-color: var(--s-accent); box-shadow: 0 0 0 2px var(--s-accent-soft); }\n.sectary-input:disabled, .sectary-textarea:disabled, .sectary-select:disabled { opacity: 0.55; }\n.sectary-input::placeholder, .sectary-textarea::placeholder { color: var(--s-muted); opacity: 1; }\n.sectary-textarea { resize: vertical; min-height: 72px; line-height: 1.55; }\n.sectary-select { width: auto; max-width: 100%; }\n.sectary-select-small { width: auto; padding: 3px 8px; border-radius: 6px; font-size: 12px; }\n.sectary-model-select { width: 100%; }\n.sectary-model .sectary-warning { display: block; }\n.sectary-composer-input { resize: none; min-height: 72px; }\n.sectary-mono { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }\n.sectary-btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; padding: 7px 12px; border: 1px solid var(--s-border); border-radius: 8px; background: var(--s-bg); color: var(--s-text); font-size: 13px; font-weight: 500; line-height: 1.4; white-space: nowrap; transition: border-color 0.12s ease, opacity 0.12s ease; }\n.sectary-btn:hover:not(:disabled) { border-color: var(--s-accent); background: var(--s-accent-soft); }\n.sectary-btn:disabled { opacity: 0.5; }\n.sectary-btn-primary { background: var(--s-accent); border-color: transparent; color: var(--s-on-accent); }\n.sectary-btn-primary:hover:not(:disabled) { border-color: transparent; background: color-mix(in srgb, var(--s-accent) 88%, var(--s-text)); }\n.sectary-btn-primary:disabled { opacity: 1; background: var(--s-panel); color: var(--s-muted); border-color: var(--s-border); }\n.sectary-btn-danger { color: var(--s-danger-text); border-color: color-mix(in srgb, var(--s-danger) 35%, var(--s-border)); background: transparent; }\n.sectary-btn-danger:hover:not(:disabled) { border-color: var(--s-danger); background: color-mix(in srgb, var(--s-danger) 10%, transparent); }\n.sectary-btn-ghost { background: transparent; border-color: transparent; color: var(--s-muted); }\n.sectary-btn-ghost:hover:not(:disabled) { color: var(--s-text); background: var(--s-panel); border-color: var(--s-border); }\n.sectary-btn-small { padding: 4px 8px; border-radius: 6px; font-size: 12px; }\n.sectary-badge { display: inline-flex; align-items: center; padding: 2px 8px; border: 1px solid var(--s-border); border-radius: 999px; background: var(--s-bg); font-size: 11px; font-weight: 500; line-height: 1.45; white-space: nowrap; color: var(--s-muted); }\n.sectary-badge.is-running, .sectary-badge.is-pending_dispatch { color: var(--s-accent); border-color: color-mix(in srgb, var(--s-accent) 40%, var(--s-border)); background: var(--s-accent-soft); }\n.sectary-badge.is-completed, .sectary-badge.is-active { color: var(--s-success-text); border-color: color-mix(in srgb, var(--s-success) 40%, var(--s-border)); background: color-mix(in srgb, var(--s-success) 9%, transparent); }\n.sectary-badge.is-failed { color: var(--s-danger-text); border-color: color-mix(in srgb, var(--s-danger) 40%, var(--s-border)); background: color-mix(in srgb, var(--s-danger) 9%, transparent); }\n.sectary-badge.is-waiting_interaction, .sectary-badge.is-paused, .sectary-badge.is-orphaned { color: var(--s-warn-text); border-color: color-mix(in srgb, var(--s-warn) 45%, var(--s-border)); background: color-mix(in srgb, var(--s-warn) 10%, transparent); }\n.sectary-badge.is-cancelled, .sectary-badge.is-ended { color: var(--s-muted); }\n.sectary-tag { display: inline-flex; align-items: center; padding: 2px 8px; border-radius: 6px; background: var(--s-accent-soft); color: var(--s-accent); font-size: 11px; font-weight: 600; white-space: nowrap; }\n.sectary-count { font-size: 12px; color: var(--s-muted); }\n.sectary-muted { color: var(--s-muted); }\n.sectary-small { font-size: 12px; }\n.sectary-hint { margin: 0; padding: 6px 2px; color: var(--s-muted); font-size: 13px; overflow-wrap: anywhere; }\n.sectary-empty { margin: 0; padding: 22px 16px; display: flex; flex-direction: column; align-items: center; gap: 6px; text-align: center; color: var(--s-muted); background: var(--s-panel); border: 1px dashed var(--s-border); border-radius: 12px; font-size: 13px; }\n.sectary-empty-title { margin: 0; font-size: 14px; font-weight: 600; color: var(--s-text); }\n.sectary-conversation-empty { margin: auto; width: min(440px, 100%); }\n.sectary-error { margin: 0; color: var(--s-danger-text); font-size: 13px; white-space: pre-wrap; overflow-wrap: anywhere; }\n.sectary-warning { margin: 0; padding: 7px 10px; border: 1px solid color-mix(in srgb, var(--s-warn) 40%, var(--s-border)); border-radius: 8px; background: color-mix(in srgb, var(--s-warn) 8%, transparent); color: var(--s-warn-text); font-size: 12px; overflow-wrap: anywhere; }\n.sectary-pre { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; font-size: 13px; }\n.sectary-code { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12px; padding: 1px 5px; border: 1px solid var(--s-border); border-radius: 5px; background: var(--s-bg); overflow-wrap: anywhere; }\n.sectary-kv { display: flex; flex-direction: column; gap: 3px; min-width: 0; }\n.sectary-kv > .sectary-muted { font-size: 11px; font-weight: 600; letter-spacing: 0.04em; text-transform: uppercase; }\n.sectary-messages { flex: 1; min-height: 0; display: flex; flex-direction: column; gap: 12px; overflow-y: auto; padding: 2px 4px 8px 2px; scrollbar-width: thin; }\n.sectary-load-older { align-self: center; flex-shrink: 0; }\n.sectary-msg { flex-shrink: 0; max-width: 90%; padding: 10px 12px; border: 1px solid var(--s-border); border-radius: 12px; background: var(--s-panel); min-width: 0; }\n.sectary-msg-user { align-self: flex-end; max-width: 80%; background: var(--s-accent); border-color: transparent; color: var(--s-on-accent); }\n.sectary-msg-assistant { align-self: flex-start; }\n.sectary-msg-tool { align-self: stretch; max-width: 100%; border-style: dashed; background: transparent; }\n.sectary-msg-streaming { border-color: var(--s-accent); }\n.sectary-msg.is-error { border-color: color-mix(in srgb, var(--s-danger) 55%, var(--s-border)); }\n.sectary-msg-head { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; margin-bottom: 5px; font-size: 11px; color: var(--s-muted); }\n.sectary-msg-user .sectary-msg-head { color: color-mix(in srgb, var(--s-on-accent) 82%, transparent); }\n.sectary-msg-role { font-weight: 600; letter-spacing: 0.02em; }\n.sectary-msg-time { margin-left: auto; opacity: 0.8; white-space: nowrap; }\n.sectary-msg-toolname { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; color: var(--s-text); overflow-wrap: anywhere; }\n.sectary-msg-body { white-space: pre-wrap; overflow-wrap: anywhere; word-break: break-word; font-size: 14px; }\n.sectary-tool-status { padding: 0 5px; border-radius: 4px; border: 1px solid var(--s-border); font-size: 10px; }\n.sectary-tool-status.is-done { color: var(--s-success-text); border-color: color-mix(in srgb, var(--s-success) 40%, var(--s-border)); }\n.sectary-tool-status.is-error { color: var(--s-danger-text); border-color: color-mix(in srgb, var(--s-danger) 40%, var(--s-border)); }\n.sectary-tool-status.is-running { color: var(--s-accent); border-color: color-mix(in srgb, var(--s-accent) 40%, var(--s-border)); }\n.sectary-composer-wrap { flex-shrink: 0; display: flex; flex-direction: column; gap: 8px; padding-top: 10px; border-top: 1px solid var(--s-border); }\n.sectary-composer { display: flex; flex-direction: column; gap: 8px; }\n.sectary-composer-bar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; }\n.sectary-running { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; color: var(--s-accent); }\n.sectary-running .sectary-dot { background: var(--s-accent); animation: sectary-pulse 1.2s ease-in-out infinite; }\n.sectary-interaction { gap: 8px; border-color: color-mix(in srgb, var(--s-warn) 38%, var(--s-border)); background: color-mix(in srgb, var(--s-warn) 5%, var(--s-panel)); }\n.sectary-interaction-head { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; font-size: 12px; }\n.sectary-interaction-title { margin: 0; font-size: 14px; font-weight: 600; overflow-wrap: anywhere; }\n.sectary-interaction-text { margin: 0; font-size: 13px; white-space: pre-wrap; overflow-wrap: anywhere; }\n.sectary-question { display: flex; flex-direction: column; gap: 6px; padding-top: 8px; border-top: 1px solid var(--s-border); }\n.sectary-question-header { font-size: 11px; font-weight: 600; color: var(--s-muted); text-transform: uppercase; letter-spacing: 0.04em; }\n.sectary-question-text { font-size: 13px; font-weight: 600; overflow-wrap: anywhere; }\n.sectary-options { display: flex; flex-direction: column; gap: 6px; }\n.sectary-option { display: flex; align-items: flex-start; gap: 8px; width: 100%; padding: 8px 10px; border: 1px solid var(--s-border); border-radius: 8px; background: var(--s-bg); color: var(--s-text); text-align: left; font-size: 13px; }\n.sectary-option:hover:not(:disabled) { border-color: var(--s-accent); }\n.sectary-option.is-active { border-color: var(--s-accent); background: var(--s-accent-soft); }\n.sectary-option:disabled { opacity: 0.55; }\n.sectary-option-mark { display: inline-flex; align-items: center; justify-content: center; width: 16px; height: 16px; margin-top: 2px; flex-shrink: 0; border: 1px solid var(--s-border); border-radius: 4px; background: var(--s-panel); color: var(--s-on-accent); font-size: 11px; line-height: 1; }\n.sectary-option.is-active .sectary-option-mark { border-color: transparent; background: var(--s-accent); }\n.sectary-option-label { display: block; overflow-wrap: anywhere; }\n.sectary-option-desc { display: block; margin-top: 2px; font-size: 12px; color: var(--s-muted); overflow-wrap: anywhere; }\n.sectary-task-detail { display: flex; flex-direction: column; gap: 10px; padding-top: 10px; border-top: 1px solid var(--s-border); }\n.sectary-followup { display: flex; flex-direction: column; gap: 8px; padding-top: 10px; border-top: 1px dashed var(--s-border); }\n.sectary-advanced-toggle { align-self: flex-start; padding-left: 0; }\n.sectary-soul-editor { min-height: 280px; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 13px; line-height: 1.55; }\n.sectary-bytes { margin-left: auto; font-size: 12px; color: var(--s-muted); white-space: nowrap; }\n.sectary-bytes.is-over { color: var(--s-danger-text); font-weight: 600; }\n.sectary-soul-bar { padding-top: 8px; border-top: 1px solid var(--s-border); }\n.sectary-token-ready { border-color: color-mix(in srgb, var(--s-accent) 55%, var(--s-border)); }\n.sectary-token-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }\n.sectary-token-value { flex: 1; min-width: 0; padding: 8px 10px; border: 1px solid var(--s-border); border-radius: 8px; background: var(--s-bg); font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12px; overflow-wrap: anywhere; user-select: all; }\n.sectary-token-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; font-size: 12px; }\n.sectary-toast { position: absolute; right: 24px; bottom: 24px; z-index: 20; display: flex; align-items: flex-start; gap: 10px; max-width: min(440px, calc(100% - 48px)); padding: 10px 12px 10px 14px; border-radius: 10px; background: var(--s-text); color: var(--s-bg); box-shadow: 0 10px 28px color-mix(in srgb, var(--s-text) 22%, transparent); font-size: 13px; overflow-wrap: anywhere; }\n.sectary-toast-ok { border-left: 4px solid var(--s-success); }\n.sectary-toast-error { border-left: 4px solid var(--s-danger); }\n.sectary-toast-close { flex-shrink: 0; padding: 0 2px; border: none; background: transparent; color: inherit; font-size: 17px; line-height: 1.2; opacity: 0.75; }\n.sectary-toast-close:hover { opacity: 1; }\n@keyframes sectary-pulse { 0%, 100% { opacity: 0.35; } 50% { opacity: 1; } }\n@media (max-width: 720px) {\n  .sectary-root { padding: 0 12px 12px; }\n  .sectary-header { padding-top: 12px; }\n  .sectary-grid-2 { grid-template-columns: minmax(0, 1fr); }\n  .sectary-msg, .sectary-msg-user { max-width: 100%; }\n  .sectary-toast { right: 12px; bottom: 12px; max-width: calc(100% - 24px); }\n  .sectary-interactions-inline { max-height: 50%; }\n}\n@media (max-width: 480px) {\n  .sectary-title { font-size: 16px; }\n  .sectary-tab { padding: 8px 10px; }\n  .sectary-card { padding: 12px; }\n  .sectary-btn { padding: 6px 10px; }\n}\n@media (prefers-reduced-motion: reduce) {\n  .sectary-root * { transition: none !important; animation: none !important; }\n}\n" },
    },
  }),
})
