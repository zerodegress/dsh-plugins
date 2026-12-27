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
  Markdown: () => Markdown,
  SectaryIcon: () => SectaryIcon,
  SectaryPage: () => SectaryPage,
  apply: () => apply,
  inject: () => inject,
  parseInline: () => parseInline,
  parseMarkdown: () => parseMarkdown,
  safeHref: () => safeHref,
  taskMetaItems: () => taskMetaItems
});
module.exports = __toCommonJS(index_exports);
var import_react5 = require("react");

// src/shared.ts
var SECTARY_ID = "sectary";
var SECTARY_RPC_CHANNEL = "/sectary";
var SECTARY_API_BASE = "/sectary/api/v1";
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
var import_react = require("react");

// client/icon.tsx
var import_jsx_runtime = require("react/jsx-runtime");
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

// client/markdown.tsx
var import_jsx_runtime2 = require("react/jsx-runtime");
function countRun(text, index, char) {
  let length = 0;
  while (text[index + length] === char) length += 1;
  return length;
}
function isSpace(char) {
  return char === " " || char === "	" || char === "\n";
}
function isWordChar(char) {
  return char !== void 0 && /[\p{L}\p{N}]/u.test(char);
}
function isEscapable(char) {
  return char !== void 0 && /["#$%&'()*+,./:;<=>?@[\\\]^_`{|}~!\-]/u.test(char);
}
function findCodeClose(text, from, run) {
  let index = from;
  while (index < text.length) {
    if (text[index] === "`") {
      const length = countRun(text, index, "`");
      if (length === run) return index;
      index += length;
      continue;
    }
    index += 1;
  }
  return -1;
}
function safeHref(dest) {
  const value = dest.trim();
  if (value === "" || /[\u0000-\u0020\u007f\s]/u.test(value)) return void 0;
  if (!/^(?:https?:\/\/|mailto:)/iu.test(value)) return void 0;
  try {
    const url = new URL(value);
    if (url.protocol === "http:" || url.protocol === "https:") return url.hostname === "" ? void 0 : value;
    if (url.protocol === "mailto:") return value.length > 7 ? value : void 0;
  } catch {
    return void 0;
  }
  return void 0;
}
function parseLinkAt(text, open) {
  if (text[open] !== "[") return null;
  let depth = 1;
  let index = open + 1;
  while (index < text.length) {
    const char = text[index];
    if (char === "\\") {
      index += 2;
      continue;
    }
    if (char === "`") {
      const run = countRun(text, index, "`");
      const close = findCodeClose(text, index + run, run);
      index = close < 0 ? index + run : close + run;
      continue;
    }
    if (char === "[") {
      depth += 1;
      index += 1;
      continue;
    }
    if (char === "]") {
      depth -= 1;
      if (depth === 0) break;
      index += 1;
      continue;
    }
    index += 1;
  }
  if (index >= text.length || text[index] !== "]") return null;
  const labelEnd = index;
  let cursor = labelEnd + 1;
  if (text[cursor] !== "(") return null;
  cursor += 1;
  while (cursor < text.length && isSpace(text[cursor])) cursor += 1;
  let dest = "";
  if (text[cursor] === "<") {
    cursor += 1;
    while (cursor < text.length && text[cursor] !== ">" && text[cursor] !== "\n") {
      if (text[cursor] === "\\" && cursor + 1 < text.length) {
        cursor += 1;
        dest += text[cursor] ?? "";
        cursor += 1;
        continue;
      }
      dest += text[cursor] ?? "";
      cursor += 1;
    }
    if (text[cursor] !== ">") return null;
    cursor += 1;
  } else {
    let parens = 0;
    while (cursor < text.length) {
      const char = text[cursor];
      if (char === "\\" && cursor + 1 < text.length && isEscapable(text[cursor + 1])) {
        dest += text[cursor + 1] ?? "";
        cursor += 2;
        continue;
      }
      if (char === "(") {
        parens += 1;
        dest += char;
        cursor += 1;
        continue;
      }
      if (char === ")") {
        if (parens === 0) break;
        parens -= 1;
        dest += char;
        cursor += 1;
        continue;
      }
      if (char === void 0 || isSpace(char)) break;
      dest += char;
      cursor += 1;
    }
    if (parens !== 0) return null;
  }
  while (cursor < text.length && isSpace(text[cursor])) cursor += 1;
  if (text[cursor] === '"' || text[cursor] === "'" || text[cursor] === "(") {
    const opener = text[cursor];
    const closer = opener === "(" ? ")" : opener;
    cursor += 1;
    let closed = false;
    while (cursor < text.length) {
      if (text[cursor] === "\\") {
        cursor += 2;
        continue;
      }
      if (text[cursor] === closer) {
        cursor += 1;
        closed = true;
        break;
      }
      cursor += 1;
    }
    if (!closed) return null;
    while (cursor < text.length && isSpace(text[cursor])) cursor += 1;
  }
  if (text[cursor] !== ")") return null;
  return { rawLabel: text.slice(open + 1, labelEnd), dest, end: cursor + 1 };
}
function wrapInline(ch, count, children) {
  if (ch === "~") return { type: "del", children };
  if (count >= 3) return { type: "strong", children: [{ type: "em", children }] };
  if (count === 2) return { type: "strong", children };
  return { type: "em", children };
}
function finalize(tokens) {
  const result = [];
  for (const token of tokens) {
    if (token.type === "delim") {
      const literal = token.ch.repeat(token.count);
      const last = result.at(-1);
      if (last !== void 0 && last.type === "text") last.value += literal;
      else result.push({ type: "text", value: literal });
      continue;
    }
    if (token.type === "text") {
      if (token.value === "") continue;
      const last = result.at(-1);
      if (last !== void 0 && last.type === "text") last.value += token.value;
      else result.push(token);
      continue;
    }
    result.push(token);
  }
  return result;
}
function parseInline(text, allowLinks = true) {
  const tokens = [];
  const openers = [];
  const pushText = (value) => {
    if (value === "") return;
    const last = tokens.at(-1);
    if (last !== void 0 && last.type === "text") last.value += value;
    else tokens.push({ type: "text", value });
  };
  let index = 0;
  while (index < text.length) {
    const char = text[index] ?? "";
    if (char === "\n") {
      const last = tokens.at(-1);
      if (last !== void 0 && last.type === "text") last.value = last.value.replace(/[ \t]+$/u, "");
      tokens.push({ type: "break" });
      index += 1;
      continue;
    }
    if (char === "\\") {
      const next = text[index + 1];
      if (next === "\n") {
        tokens.push({ type: "break" });
        index += 2;
        continue;
      }
      if (isEscapable(next)) {
        pushText(next ?? "");
        index += 2;
        continue;
      }
      pushText("\\");
      index += 1;
      continue;
    }
    if (char === "`") {
      const run = countRun(text, index, "`");
      const close = findCodeClose(text, index + run, run);
      if (close < 0) {
        pushText("`".repeat(run));
        index += run;
        continue;
      }
      let value = text.slice(index + run, close).replace(/\n/gu, " ");
      if (value.length >= 2 && value.startsWith(" ") && value.endsWith(" ") && value.trim() !== "") value = value.slice(1, -1);
      tokens.push({ type: "code", value });
      index = close + run;
      continue;
    }
    if (char === "[" || char === "!" && text[index + 1] === "[") {
      if (!allowLinks) {
        pushText(char);
        index += 1;
        continue;
      }
      const image = char === "!";
      const open = image ? index + 1 : index;
      const match = parseLinkAt(text, open);
      if (match === null) {
        pushText(char);
        index += 1;
        continue;
      }
      const label = parseInline(match.rawLabel, false);
      const href = safeHref(match.dest);
      if (href !== void 0) {
        const children = label.length > 0 ? label : [{ type: "text", value: href }];
        tokens.push({ type: "link", href, children });
      } else {
        for (const node of label) tokens.push(node);
      }
      index = match.end;
      continue;
    }
    if (char === "*" || char === "_" || char === "~") {
      const run = countRun(text, index, char);
      if (char === "~" && run !== 2 || char !== "~" && run > 3) {
        pushText(char.repeat(run));
        index += run;
        continue;
      }
      const prev = text[index - 1];
      const next = text[index + run];
      const prevSpace = prev === void 0 || /\s/u.test(prev);
      const nextSpace = next === void 0 || /\s/u.test(next);
      let canOpen = !nextSpace;
      let canClose = !prevSpace;
      if (char === "_") {
        if (isWordChar(prev)) canOpen = false;
        if (isWordChar(next)) canClose = false;
      }
      if (!canOpen && !canClose) {
        pushText(char.repeat(run));
        index += run;
        continue;
      }
      let remaining = run;
      if (canClose) {
        while (remaining > 0) {
          let position = -1;
          for (let stackIndex = openers.length - 1; stackIndex >= 0; stackIndex -= 1) {
            const openerIndex2 = openers[stackIndex];
            if (openerIndex2 === void 0) {
              openers.splice(stackIndex, 1);
              continue;
            }
            const opener2 = tokens[openerIndex2];
            if (opener2 === void 0 || opener2.type !== "delim") {
              openers.splice(stackIndex, 1);
              continue;
            }
            if (opener2.ch !== char) continue;
            if (opener2.count > remaining) continue;
            position = stackIndex;
            break;
          }
          if (position < 0) break;
          const openerIndex = openers[position];
          if (openerIndex === void 0) break;
          const opener = tokens[openerIndex];
          if (opener === void 0 || opener.type !== "delim") break;
          openers.length = position;
          const inner = finalize(tokens.splice(openerIndex + 1));
          remaining -= opener.count;
          tokens[openerIndex] = wrapInline(char, opener.count, inner);
        }
      }
      if (remaining > 0) {
        if (canOpen) {
          tokens.push({ type: "delim", ch: char, count: remaining, canOpen, canClose });
          openers.push(tokens.length - 1);
        } else {
          pushText(char.repeat(remaining));
        }
      }
      index += run;
      continue;
    }
    pushText(char);
    index += 1;
  }
  return finalize(tokens);
}
function leadingSpaces(line) {
  let length = 0;
  while (line[length] === " ") length += 1;
  return length;
}
function stripIndent(line, indent) {
  let index = 0;
  while (index < indent && line[index] === " ") index += 1;
  return line.slice(index);
}
function matchFenceOpen(line) {
  const match = /^ {0,3}(`{3,}|~{3,})(.*)$/u.exec(line);
  if (match === null) return null;
  const marker = match[1] ?? "";
  const info = (match[2] ?? "").trim();
  if (marker.startsWith("`") && info.includes("`")) return null;
  const lang = info.split(/\s+/u)[0] ?? "";
  return { char: marker.charAt(0), length: marker.length, lang };
}
function isFenceClose(line, fence) {
  const match = /^ {0,3}(`{3,}|~{3,})[ \t]*$/u.exec(line);
  if (match === null) return false;
  const marker = match[1] ?? "";
  return marker.charAt(0) === fence.char && marker.length >= fence.length;
}
function matchHeading(line) {
  const match = /^ {0,3}(#{1,6})(?:[ \t]+(.*?)|[ \t]*)$/u.exec(line);
  if (match === null) return null;
  const text = (match[2] ?? "").replace(/[ \t]+#+[ \t]*$/u, "").trim();
  return { level: (match[1] ?? "").length, text };
}
function isHorizontalRule(line) {
  return /^ {0,3}(?:(?:\*[ \t]*){3,}|(?:-[ \t]*){3,}|(?:_[ \t]*){3,})$/u.test(line);
}
function isBlockquote(line) {
  return /^ {0,3}>/u.test(line);
}
function matchListItem(line) {
  const indent = leadingSpaces(line);
  if (indent > 3) return null;
  const rest = line.slice(indent);
  let match = /^([-*+])([ \t]*)(.*)$/u.exec(rest);
  if (match !== null) {
    const marker = match[1] ?? "";
    const spacing = match[2] ?? "";
    const content = match[3] ?? "";
    if (spacing === "" && content !== "") return null;
    return { indent, ordered: false, number: 1, marker, content, contentIndent: indent + marker.length + Math.max(spacing.length, 1) };
  }
  match = /^(\d{1,9})([.)])([ \t]*)(.*)$/u.exec(rest);
  if (match !== null) {
    const marker = `${match[1] ?? ""}${match[2] ?? ""}`;
    const spacing = match[3] ?? "";
    const content = match[4] ?? "";
    if (spacing === "" && content !== "") return null;
    return { indent, ordered: true, number: Number(match[1]), marker, content, contentIndent: indent + marker.length + Math.max(spacing.length, 1) };
  }
  return null;
}
function isBlockStart(line) {
  return matchFenceOpen(line) !== null || matchHeading(line) !== null || isHorizontalRule(line) || isBlockquote(line) || matchListItem(line) !== null;
}
function splitTableRow(line) {
  let source = line.trim();
  if (source.startsWith("|")) source = source.slice(1);
  const cells = [];
  let cell = "";
  let index = 0;
  let ended = false;
  while (index < source.length) {
    const char = source[index] ?? "";
    if (char === "\\" && index + 1 < source.length) {
      const next = source[index + 1] ?? "";
      if (next === "|") {
        cell += "|";
        index += 2;
        continue;
      }
      cell += char + next;
      index += 2;
      continue;
    }
    if (char === "`") {
      const run = countRun(source, index, "`");
      const close = findCodeClose(source, index + run, run);
      if (close >= 0) {
        cell += source.slice(index, close + run);
        index = close + run;
        continue;
      }
      cell += "`".repeat(run);
      index += run;
      continue;
    }
    if (char === "|") {
      cells.push(cell.trim());
      cell = "";
      index += 1;
      if (index === source.length) ended = true;
      continue;
    }
    cell += char;
    index += 1;
  }
  if (!ended) cells.push(cell.trim());
  return cells;
}
function parseDelimiterRow(line) {
  if (!line.includes("-") || !line.includes("|")) return null;
  const cells = splitTableRow(line);
  if (cells.length === 0) return null;
  const align = [];
  for (const cell of cells) {
    if (!/^:?-+:?$/u.test(cell)) return null;
    const left = cell.startsWith(":");
    const right = cell.endsWith(":");
    align.push(left && right ? "center" : left ? "left" : right ? "right" : void 0);
  }
  return align;
}
function parseTableAt(lines, start) {
  const headerLine = lines[start] ?? "";
  if (headerLine.trim() === "" || !headerLine.includes("|") || isBlockStart(headerLine)) return null;
  const delimiterLine = lines[start + 1];
  if (delimiterLine === void 0) return null;
  const align = parseDelimiterRow(delimiterLine);
  if (align === null) return null;
  const header = splitTableRow(headerLine);
  if (header.length === 0 || header.length !== align.length) return null;
  const rows = [];
  let index = start + 2;
  while (index < lines.length) {
    const line = lines[index] ?? "";
    if (line.trim() === "" || !line.includes("|") || isBlockStart(line)) break;
    const cells = splitTableRow(line);
    if (cells.length === 0) break;
    rows.push(align.map((_, column) => cells[column] ?? ""));
    index += 1;
  }
  return { block: { type: "table", align, header, rows }, next: index };
}
function parseListAt(lines, start) {
  const first = matchListItem(lines[start] ?? "");
  if (first === null) return null;
  const ordered = first.ordered;
  const items = [];
  let index = start;
  let done = false;
  while (index < lines.length && !done) {
    const current = lines[index] ?? "";
    if (isHorizontalRule(current) || matchFenceOpen(current) !== null || matchHeading(current) !== null || isBlockquote(current)) break;
    const marker = matchListItem(current);
    if (marker === null || marker.ordered !== ordered || marker.indent !== first.indent) break;
    if (items.length > 0 && marker.indent !== first.indent) break;
    const itemLines = [marker.content];
    const itemIndent = marker.contentIndent;
    index += 1;
    while (index < lines.length) {
      const line = lines[index] ?? "";
      if (line.trim() === "") {
        let nextIndex = index;
        while (nextIndex < lines.length && (lines[nextIndex] ?? "").trim() === "") nextIndex += 1;
        if (nextIndex >= lines.length) {
          index = nextIndex;
          done = true;
          break;
        }
        const nextLine = lines[nextIndex] ?? "";
        const nextMarker3 = matchListItem(nextLine);
        if (nextMarker3 !== null && nextMarker3.ordered === ordered && nextMarker3.indent === first.indent) {
          index = nextIndex;
          break;
        }
        if (leadingSpaces(nextLine) >= itemIndent) {
          while (index < nextIndex) {
            itemLines.push("");
            index += 1;
          }
          continue;
        }
        index = nextIndex;
        done = true;
        break;
      }
      const lineIndent = leadingSpaces(line);
      const nextMarker2 = matchListItem(line);
      if (nextMarker2 !== null && nextMarker2.indent <= first.indent) break;
      if (lineIndent >= itemIndent) {
        itemLines.push(stripIndent(line, itemIndent));
        index += 1;
        continue;
      }
      if (nextMarker2 !== null && lineIndent > first.indent) {
        itemLines.push(stripIndent(line, Math.min(lineIndent, itemIndent)));
        index += 1;
        continue;
      }
      if (isBlockStart(line)) {
        done = true;
        break;
      }
      itemLines.push(line.trimStart());
      index += 1;
    }
    items.push({ blocks: parseBlocks(itemLines) });
    if (done) break;
    if (index >= lines.length) break;
    const nextMarker = matchListItem(lines[index] ?? "");
    if (nextMarker === null || nextMarker.ordered !== ordered || nextMarker.indent !== first.indent) break;
  }
  return { block: { type: "list", ordered, start: ordered ? first.number : 1, items }, next: index };
}
function parseBlocks(lines) {
  const blocks = [];
  let index = 0;
  while (index < lines.length) {
    const line = lines[index] ?? "";
    if (line.trim() === "") {
      index += 1;
      continue;
    }
    const fence = matchFenceOpen(line);
    if (fence !== null) {
      const codeLines = [];
      index += 1;
      while (index < lines.length) {
        const current = lines[index] ?? "";
        if (isFenceClose(current, fence)) {
          index += 1;
          break;
        }
        codeLines.push(current);
        index += 1;
      }
      blocks.push({ type: "code", lang: fence.lang, text: codeLines.join("\n") });
      continue;
    }
    const heading = matchHeading(line);
    if (heading !== null) {
      blocks.push({ type: "heading", level: heading.level, text: heading.text });
      index += 1;
      continue;
    }
    if (isHorizontalRule(line)) {
      blocks.push({ type: "hr" });
      index += 1;
      continue;
    }
    if (isBlockquote(line)) {
      const inner = [];
      while (index < lines.length) {
        const match = /^ {0,3}>[ \t]?(.*)$/u.exec(lines[index] ?? "");
        if (match === null) break;
        inner.push(match[1] ?? "");
        index += 1;
      }
      blocks.push({ type: "blockquote", blocks: parseBlocks(inner) });
      continue;
    }
    const table = parseTableAt(lines, index);
    if (table !== null) {
      blocks.push(table.block);
      index = table.next;
      continue;
    }
    const list = parseListAt(lines, index);
    if (list !== null) {
      blocks.push(list.block);
      index = list.next;
      continue;
    }
    const paragraphLines = [];
    while (index < lines.length) {
      const current = lines[index] ?? "";
      if (current.trim() === "") break;
      if (paragraphLines.length > 0 && (isBlockStart(current) || parseTableAt(lines, index) !== null)) break;
      paragraphLines.push(current.trimStart());
      index += 1;
    }
    const paragraph = paragraphLines.join("\n").trimEnd();
    if (paragraph !== "") blocks.push({ type: "paragraph", text: paragraph });
    else index += 1;
  }
  return blocks;
}
function parseMarkdown(text) {
  const source = typeof text === "string" ? text : "";
  return parseBlocks(source.replace(/\r\n?/gu, "\n").split("\n"));
}
function renderInlines(nodes, prefix) {
  return nodes.map((node, index) => {
    const key = `${prefix}-${index}`;
    switch (node.type) {
      case "text":
        return node.value;
      case "break":
        return /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("br", {}, key);
      case "code":
        return /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("code", { className: "sectary-md-inline-code", children: node.value }, key);
      case "strong":
        return /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("strong", { children: renderInlines(node.children, key) }, key);
      case "em":
        return /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("em", { children: renderInlines(node.children, key) }, key);
      case "del":
        return /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("del", { children: renderInlines(node.children, key) }, key);
      case "link":
        return /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("a", { className: "sectary-md-link", href: node.href, target: "_blank", rel: "noopener noreferrer", children: renderInlines(node.children, key) }, key);
    }
  });
}
function renderInlineEntries(text, prefix, caretAtEnd) {
  const content = renderInlines(parseInline(text), prefix);
  if (caretAtEnd) content.push(/* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "sectary-md-caret", "aria-hidden": "true" }, `${prefix}-caret`));
  return content;
}
function alignmentStyle(align) {
  return align === void 0 ? void 0 : { textAlign: align };
}
function renderTable(block, key, caretAtEnd) {
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { className: "sectary-md-table-wrap", children: /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("table", { children: [
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("thead", { children: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("tr", { children: block.header.map((text, column) => /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("th", { style: alignmentStyle(block.align[column]), children: renderInlineEntries(text, `${key}-h-${column}`, caretAtEnd && block.rows.length === 0 && column === block.header.length - 1) }, `${key}-h-${column}`)) }) }),
    block.rows.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("tbody", { children: block.rows.map((row, rowIndex) => /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("tr", { children: row.map((text, column) => /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("td", { style: alignmentStyle(block.align[column]), children: renderInlineEntries(text, `${key}-r-${rowIndex}-c-${column}`, caretAtEnd && rowIndex === block.rows.length - 1 && column === row.length - 1) }, `${key}-r-${rowIndex}-c-${column}`)) }, `${key}-r-${rowIndex}`)) })
  ] }) }, key);
}
function renderBlock(block, key, caretAtEnd) {
  switch (block.type) {
    case "paragraph":
      return /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { children: renderInlineEntries(block.text, key, caretAtEnd) }, key);
    case "heading": {
      const content = renderInlineEntries(block.text, key, caretAtEnd);
      if (block.level === 1) return /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("h1", { children: content }, key);
      if (block.level === 2) return /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("h2", { children: content }, key);
      if (block.level === 3) return /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("h3", { children: content }, key);
      if (block.level === 4) return /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("h4", { children: content }, key);
      if (block.level === 5) return /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("h5", { children: content }, key);
      return /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("h6", { children: content }, key);
    }
    case "code":
      return /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "sectary-md-codeblock", children: [
        block.lang !== "" && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "sectary-md-lang", children: block.lang }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("pre", { children: /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("code", { children: [
          block.text,
          caretAtEnd && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "sectary-md-caret", "aria-hidden": "true" })
        ] }) })
      ] }, key);
    case "blockquote":
      return /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("blockquote", { children: renderBlocks(block.blocks, `${key}-q`, caretAtEnd) }, key);
    case "list": {
      const items = block.items.map((item, itemIndex) => /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("li", { children: renderBlocks(item.blocks, `${key}-li-${itemIndex}`, caretAtEnd && itemIndex === block.items.length - 1) }, `${key}-li-${itemIndex}`));
      return block.ordered ? /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("ol", { start: block.start === 1 ? void 0 : block.start, children: items }, key) : /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("ul", { children: items }, key);
    }
    case "table":
      return renderTable(block, key, caretAtEnd);
    case "hr":
      return /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("hr", {}, key);
  }
}
function renderBlocks(blocks, prefix, caretAtEnd = false) {
  return blocks.map((block, index) => renderBlock(block, `${prefix}-b${index}`, caretAtEnd && index === blocks.length - 1));
}
function Markdown({ text, className, streaming = false }) {
  const classes = className === void 0 || className === "" ? "sectary-md" : `sectary-md ${className}`;
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { className: classes, children: renderBlocks(parseMarkdown(text), "md", streaming) });
}

// client/task-meta.ts
function clean(value) {
  return typeof value === "string" ? value.trim() : "";
}
function taskModelLabel(task) {
  const provider = clean(task.provider);
  const model = clean(task.model);
  const effort = clean(task.reasoningEffort);
  const base = provider !== "" && model !== "" ? `${provider}/${model}` : model !== "" ? model : provider;
  if (base === "") return effort;
  return effort === "" ? base : `${base} · ${effort}`;
}
function taskMetaItems(task, t) {
  const items = [];
  const model = taskModelLabel(task);
  if (model !== "") items.push({ kind: "model", text: model });
  if (task.agentTeam === true) items.push({ kind: "team", text: t("conv.task.agentTeam") });
  const permission = clean(task.permissionMode);
  if (permission !== "") items.push({ kind: "permission", text: t("conv.task.permissionModeValue", { mode: permission }) });
  return items;
}

// client/conversation.tsx
var import_jsx_runtime3 = require("react/jsx-runtime");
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
  return /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("article", { className: `sectary-card sectary-interaction sectary-interaction-${item.kind}`, "data-interaction": item.id, children: [
    /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("header", { className: "sectary-interaction-head", children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "sectary-tag", children: isApproval ? t("interactions.approval") : t("interactions.question") }),
      item.toolName !== void 0 && /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("span", { className: "sectary-muted", children: [
        t("interactions.tool"),
        ": ",
        item.toolName
      ] })
    ] }),
    item.title !== void 0 && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("h3", { className: "sectary-interaction-title", children: item.title }),
    item.reason !== void 0 && /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("p", { className: "sectary-interaction-text", children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("span", { className: "sectary-muted", children: [
        t("interactions.reason"),
        ": "
      ] }),
      item.reason
    ] }),
    item.detail !== void 0 && /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("p", { className: "sectary-interaction-text", children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("span", { className: "sectary-muted", children: [
        t("interactions.detail"),
        ": "
      ] }),
      item.detail
    ] }),
    !isApproval && (item.questions ?? []).map((question) => {
      const draft = drafts[question.id] ?? { selected: [], custom: "" };
      const options = question.options ?? [];
      return /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "sectary-question", children: [
        question.header !== void 0 && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("div", { className: "sectary-question-header", children: question.header }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("div", { className: "sectary-question-text", children: question.question }),
        options.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "sectary-options", role: "group", children: [
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("div", { className: "sectary-muted sectary-small", children: question.multiSelect === true ? t("interactions.selectManyHint") : t("interactions.selectHint") }),
          options.map((option) => {
            const active = draft.selected.includes(option.label);
            return /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)(
              "button",
              {
                type: "button",
                className: `sectary-option${active ? " is-active" : ""}`,
                "aria-pressed": active,
                onClick: () => toggle(question, option.label),
                disabled: busy,
                children: [
                  /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "sectary-option-mark", "aria-hidden": "true", children: active ? "✓" : "" }),
                  /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("span", { children: [
                    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "sectary-option-label", children: option.label }),
                    option.description !== void 0 && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "sectary-option-desc", children: option.description })
                  ] })
                ]
              },
              option.label
            );
          })
        ] }),
        question.allowCustom !== false && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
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
    error !== "" && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { className: "sectary-error", role: "alert", children: error }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("div", { className: "sectary-actions", children: isApproval ? /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)(import_jsx_runtime3.Fragment, { children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("button", { type: "button", className: "sectary-btn sectary-btn-primary", disabled: busy, onClick: () => void answer({ decision: "allow" }), children: t("interactions.allow") }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("button", { type: "button", className: "sectary-btn sectary-btn-danger", disabled: busy, onClick: () => void answer({ decision: "reject" }), children: t("interactions.reject") })
    ] }) : /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("button", { type: "button", className: "sectary-btn sectary-btn-primary", disabled: busy, onClick: () => void submitQuestions(), children: busy ? t("interactions.submitting") : t("interactions.submit") }) })
  ] });
}
function TaskGlyph() {
  return /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("svg", { width: "15", height: "15", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "1.8", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true", children: [
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("rect", { x: "3", y: "4", width: "18", height: "16", rx: "3" }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("path", { d: "m7 9 3 3-3 3M13 15h4" })
  ] });
}
function TeamGlyph() {
  return /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("svg", { width: "12", height: "12", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "1.8", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true", children: [
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("circle", { cx: "9", cy: "8", r: "3" }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("path", { d: "M3.5 19c0-3 2.5-5 5.5-5s5.5 2 5.5 5" }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("circle", { cx: "17", cy: "9", r: "2.5" }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("path", { d: "M16 14c2.8 0 4.5 1.8 4.5 4.5" })
  ] });
}
function CalendarGlyph({ size = 15 }) {
  return /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("svg", { width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "1.8", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true", children: [
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("rect", { x: "3", y: "5", width: "18", height: "16", rx: "3" }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("path", { d: "M3 10h18M8 3v4M16 3v4M8 14h2M14 14h2M8 17h2" })
  ] });
}
function ClockGlyph() {
  return /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("svg", { width: "13", height: "13", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "1.8", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true", children: [
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("circle", { cx: "12", cy: "12", r: "9" }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("path", { d: "M12 7v5l3 2" })
  ] });
}
function ShieldGlyph() {
  return /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("svg", { width: "13", height: "13", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "1.8", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true", children: [
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("path", { d: "M12 3 4 7v6c0 5 3.4 7.7 8 8 4.6-.3 8-3 8-8V7l-8-4Z" }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("path", { d: "m8.5 12 2.3 2.3 4.7-4.6" })
  ] });
}
function SendGlyph() {
  return /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("svg", { width: "16", height: "16", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true", children: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("path", { d: "M12 19V5M6 11l6-6 6 6" }) });
}
function StopGlyph() {
  return /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("svg", { width: "12", height: "12", viewBox: "0 0 24 24", fill: "currentColor", "aria-hidden": "true", children: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("rect", { x: "5", y: "5", width: "14", height: "14", rx: "2" }) });
}
function ExternalGlyph() {
  return /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("svg", { width: "12", height: "12", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true", children: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("path", { d: "M7 17 17 7M9 7h8v8" }) });
}
function clipText(text, limit) {
  return text.length <= limit ? text : `${text.slice(0, limit)}…`;
}
function taskTime(task) {
  const value = Date.parse(task.createdAt);
  return Number.isNaN(value) ? 0 : value;
}
function scheduleTime(schedule) {
  const value = Date.parse(schedule.createdAt ?? schedule.updatedAt ?? schedule.nextAt ?? "");
  return Number.isNaN(value) ? Number.MAX_SAFE_INTEGER : value;
}
function buildBlocks(messages, tasks, schedules) {
  const visible = messages.filter((message) => message.role !== "tool" && message.text.trim() !== "");
  const blocks = [];
  for (const message of visible) {
    const previous = blocks.at(-1);
    const startsBlock = message.role === "user" || previous === void 0 || message.role === "assistant" && message.turn !== void 0 && previous.lastTurn !== void 0 && message.turn !== previous.lastTurn;
    let block = previous;
    if (startsBlock || block === void 0) {
      block = { key: `block-${blocks.length}-${message.id}`, messages: [], tasks: [], schedules: [] };
      blocks.push(block);
    }
    block.messages.push(message);
    if (message.turn !== void 0) block.lastTurn = message.turn;
  }
  if (blocks.length === 0) blocks.push({ key: "block-only-cards", messages: [], tasks: [], schedules: [] });
  for (let index = 0; index < blocks.length; index += 1) {
    const block = blocks[index];
    if (block === void 0) continue;
    const first = block.messages[0];
    if (first !== void 0) block.start = first.time;
    const next = blocks[index + 1];
    if (next !== void 0) block.nextStart = next.messages[0]?.time;
  }
  const firstStart = blocks[0]?.start;
  let oldest;
  const place = (time) => {
    const firstBlock = blocks[0];
    if (firstBlock === void 0) {
      const created = { key: "block-cards", messages: [], tasks: [], schedules: [] };
      blocks.push(created);
      return created;
    }
    if (firstStart !== void 0 && time < firstStart) {
      if (oldest === void 0) {
        oldest = { key: "block-oldest-cards", start: time, nextStart: firstStart, messages: [], tasks: [], schedules: [] };
        blocks.unshift(oldest);
      }
      return oldest;
    }
    for (const block of blocks) {
      if (block.key === "block-oldest-cards") continue;
      if (block.nextStart === void 0 || time < block.nextStart) return block;
    }
    return blocks.at(-1) ?? firstBlock;
  };
  const orderedTasks = [...tasks].sort((left, right) => taskTime(left) - taskTime(right));
  for (const task of orderedTasks) place(taskTime(task)).tasks.push(task);
  const orderedSchedules = [...schedules].sort((left, right) => scheduleTime(left) - scheduleTime(right));
  for (const schedule of orderedSchedules) place(scheduleTime(schedule)).schedules.push(schedule);
  return blocks;
}
var WEEKDAY_KEYS = { MO: "mon", TU: "tue", WE: "wed", TH: "thu", FR: "fri", SA: "sat", SU: "sun" };
function scheduleRuleLabel(schedule, t) {
  const timing = schedule.timing;
  if (typeof timing !== "object" || timing === null || Array.isArray(timing)) return "";
  const raw = timing.rrule;
  if (typeof raw !== "string") return "";
  const rule = raw.split(/\r?\n/u).map((line) => line.trim()).find((line) => line.toUpperCase().startsWith("RRULE:"))?.slice(6) ?? raw.trim();
  const fields = /* @__PURE__ */ new Map();
  for (const part of rule.split(";")) {
    const [name, value] = part.split("=", 2);
    if (name !== void 0 && value !== void 0) fields.set(name.toUpperCase(), value);
  }
  const frequency = fields.get("FREQ")?.toUpperCase();
  const hours = fields.get("BYHOUR")?.split(",") ?? [];
  const minutes = fields.get("BYMINUTE")?.split(",") ?? [];
  const days = fields.get("BYDAY")?.split(",") ?? [];
  if (hours.length > 1 || minutes.length > 1 || days.some((day) => !Object.hasOwn(WEEKDAY_KEYS, day))) return rule;
  let base = "";
  if (frequency === "WEEKLY" && days.length > 0) {
    const labels = days.map((day) => t(`conv.weekday.${WEEKDAY_KEYS[day]}`));
    base = t("conv.schedule.weekly", { days: labels.join(t("conv.weekdaySeparator")) });
  } else if (frequency === "DAILY") base = t("conv.schedule.daily");
  else if (frequency === "HOURLY") base = t("conv.schedule.hourly");
  else return rule;
  if (hours.length === 1 && minutes.length <= 1) {
    const hour = Number(hours[0]);
    const minute = minutes.length === 1 ? Number(minutes[0]) : 0;
    if (Number.isInteger(hour) && Number.isInteger(minute) && hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59) {
      const time = `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
      return t("conv.schedule.withTime", { rule: base, time });
    }
  }
  return base;
}
function TaskCard({ task, interactions, call, t, onResolved, onRefresh, onOpenWorker }) {
  const pending = interactions.filter((item) => item.taskId === task.id);
  const latest = task.lastReply?.trim() ?? "";
  const running = task.status === "running" || task.status === "pending_dispatch" || task.status === "waiting_interaction";
  const settings = taskMetaItems(task, t);
  return /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("section", { className: `sectary-dispatch-card is-${task.status}`, "aria-label": t("conv.workerCard"), children: [
    /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("header", { className: "sectary-dispatch-head", children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "sectary-dispatch-icon", "aria-hidden": "true", children: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(TaskGlyph, {}) }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("h3", { className: "sectary-dispatch-title", children: task.title }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("span", { className: `sectary-dispatch-badge is-${task.status}`, children: [
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "sectary-dispatch-badge-dot", "aria-hidden": "true" }),
        t(`tasks.status.${task.status}`)
      ] })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "sectary-dispatch-body", children: [
      running && /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "sectary-dispatch-progress", children: [
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "sectary-dispatch-pulse", "aria-hidden": "true" }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { children: latest !== "" ? clipText(latest, 800) : t(`conv.taskProgress.${task.status}`) })
      ] }),
      task.status === "waiting_interaction" && latest !== "" && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Markdown, { className: "sectary-dispatch-result", text: clipText(latest, 1200) }),
      task.status === "completed" && (latest !== "" ? /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Markdown, { className: "sectary-dispatch-result", text: clipText(latest, 4e3) }) : /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("div", { className: "sectary-dispatch-result", children: t("conv.taskNoReply") })),
      task.status === "failed" && (latest !== "" ? /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Markdown, { className: "sectary-dispatch-result is-error", text: clipText(latest, 1200) }) : /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("div", { className: "sectary-dispatch-result is-error", children: task.error ?? t("conv.taskFailed") })),
      task.status === "cancelled" && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("div", { className: "sectary-dispatch-result", children: t("conv.taskCancelled") }),
      task.status === "orphaned" && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("div", { className: "sectary-dispatch-result", children: t("conv.taskOrphaned") }),
      task.status === "waiting_interaction" && pending.length === 0 && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("div", { className: "sectary-dispatch-hint", children: t("conv.taskWaitingHint") }),
      pending.map((item) => /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("div", { className: "sectary-task-interaction", children: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(InteractionCard, { item, call, t, onResolved, onRefresh }) }, item.id))
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("footer", { className: "sectary-dispatch-footer", children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "sectary-dispatch-metas", children: [
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "sectary-dispatch-meta", children: task.agentPreset === void 0 ? t("conv.workerLabel") : `${t("conv.workerLabel")} · ${task.agentPreset}` }),
        settings.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "sectary-dispatch-chips", children: settings.map((item) => /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)(
          "span",
          {
            className: `sectary-dispatch-chip is-${item.kind}`,
            title: item.kind === "model" ? t("conv.task.model") : item.kind === "team" ? t("conv.task.agentTeam") : t("conv.task.permissionMode"),
            children: [
              item.kind === "team" && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(TeamGlyph, {}),
              item.text
            ]
          },
          item.kind
        )) })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("button", { type: "button", className: "sectary-dispatch-link", onClick: () => onOpenWorker(task.workerSessionId), children: [
        t("conv.openSession"),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(ExternalGlyph, {})
      ] })
    ] })
  ] });
}
function ScheduleCard({ schedule, t }) {
  const rule = scheduleRuleLabel(schedule, t);
  const next = schedule.nextAt === void 0 ? "" : t("conv.schedule.next", { time: formatTime(schedule.nextAt) });
  const timing = [rule, next].filter((part) => part !== "").join(" · ");
  return /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("section", { className: `sectary-dispatch-card sectary-schedule-card is-${schedule.status}`, "aria-label": t("conv.scheduleCard"), children: [
    /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("header", { className: "sectary-dispatch-head", children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "sectary-dispatch-icon", "aria-hidden": "true", children: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(CalendarGlyph, {}) }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("h3", { className: "sectary-dispatch-title", children: schedule.title }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("span", { className: `sectary-dispatch-badge is-${schedule.status}`, children: [
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "sectary-dispatch-badge-dot", "aria-hidden": "true" }),
        t(`schedules.status.${schedule.status}`)
      ] })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "sectary-schedule-body", children: [
      timing !== "" && /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "sectary-schedule-when", children: [
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(ClockGlyph, {}),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { children: timing })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("div", { className: "sectary-schedule-hint", children: t("conv.scheduleHint") })
    ] })
  ] });
}
function ConversationPanel(props) {
  const { call, t, online, available, unavailable = false, revision, stream, onStreamClear, onRefresh, interactions, onInteractionResolved, onInteractionRefresh, onOpenWorker } = props;
  const [messages, setMessages] = (0, import_react.useState)([]);
  const [tasks, setTasks] = (0, import_react.useState)([]);
  const [schedules, setSchedules] = (0, import_react.useState)([]);
  const [running, setRunning] = (0, import_react.useState)(false);
  const [truncated, setTruncated] = (0, import_react.useState)(false);
  const [nextBefore, setNextBefore] = (0, import_react.useState)(void 0);
  const [loading, setLoading] = (0, import_react.useState)(true);
  const [olderBusy, setOlderBusy] = (0, import_react.useState)(false);
  const [draft, setDraft] = (0, import_react.useState)("");
  const [sending, setSending] = (0, import_react.useState)(false);
  const [cancelling, setCancelling] = (0, import_react.useState)(false);
  const [error, setError] = (0, import_react.useState)("");
  const scroller = (0, import_react.useRef)(null);
  const stick = (0, import_react.useRef)(true);
  (0, import_react.useEffect)(() => {
    if (!online || !available) {
      setLoading(false);
      if (!available) {
        setMessages([]);
        setRunning(false);
        setNextBefore(void 0);
        setTruncated(false);
        setTasks([]);
        setSchedules([]);
      }
      return;
    }
    const abort = new AbortController();
    setLoading(true);
    setError("");
    const background = (operation) => call(operation, {}, abort.signal).catch((err) => {
      if (abort.signal.aborted || isAbort(err)) return null;
      return null;
    });
    void Promise.all([
      call("conversation.history", { limit: 100 }, abort.signal),
      background("tasks.list"),
      background("schedules.list")
    ]).then(([history, taskList, scheduleList]) => {
      if (abort.signal.aborted) return;
      setMessages(history.messages);
      setRunning(history.running);
      setTruncated(history.truncated);
      setNextBefore(history.nextBefore);
      if (taskList !== null) setTasks(taskList);
      if (scheduleList !== null) setSchedules(scheduleList);
      setLoading(false);
      if (!history.running) onStreamClear();
    }).catch((err) => {
      if (abort.signal.aborted || isAbort(err)) return;
      setLoading(false);
      setError(errorText(err, t));
    });
    return () => abort.abort();
  }, [online, available, revision, call, t, onStreamClear]);
  (0, import_react.useEffect)(() => {
    const node = scroller.current;
    if (node !== null && stick.current) node.scrollTop = node.scrollHeight;
  }, [messages, tasks, schedules, stream?.text, interactions]);
  const trackScroll = () => {
    const node = scroller.current;
    if (node !== null) stick.current = node.scrollHeight - node.scrollTop - node.clientHeight < 96;
  };
  const loadOlder = async () => {
    if (nextBefore === void 0 || !online || olderBusy) return;
    setOlderBusy(true);
    setError("");
    try {
      const older = await call("conversation.history", { limit: 100, before: nextBefore });
      const seen = /* @__PURE__ */ new Set();
      setMessages((previous) => {
        const result = [];
        for (const message of [...older.messages, ...previous]) {
          const key = message.seq !== void 0 ? `seq:${message.seq}:${message.id}` : `id:${message.id}`;
          if (seen.has(key)) continue;
          seen.add(key);
          result.push(message);
        }
        return result;
      });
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
      await call("conversation.send", { text, requestId: requestId() });
      setDraft("");
      setRunning(true);
      stick.current = true;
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
  const visibleCount = messages.filter((message) => message.role !== "tool" && message.text.trim() !== "").length;
  const empty = visibleCount === 0 && tasks.length === 0 && schedules.length === 0 && stream === null;
  const blocks = buildBlocks(messages, tasks, schedules);
  const coreInteractions = interactions.filter((item) => item.taskId === void 0);
  return /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "sectary-conversation", children: [
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("div", { className: "sectary-thread", ref: scroller, onScroll: trackScroll, role: "log", "aria-live": "polite", "aria-label": t("nav.conversation"), children: /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "sectary-thread-inner", children: [
      truncated && nextBefore !== void 0 && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("button", { type: "button", className: "sectary-btn sectary-btn-ghost sectary-load-older", disabled: olderBusy, onClick: () => void loadOlder(), children: olderBusy ? t("conv.loadingOlder") : t("conv.loadOlder") }),
      !online && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { className: "sectary-hint", children: t("conv.offlineHint") }),
      online && unavailable && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { className: "sectary-hint", children: t("conv.coreUnavailableHint") }),
      loading && messages.length === 0 && tasks.length === 0 && schedules.length === 0 && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { className: "sectary-hint", children: t("state.loading") }),
      !loading && ready && empty && /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "sectary-chat-empty", children: [
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "sectary-chat-empty-mark", "aria-hidden": "true", children: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(SectaryIcon, { size: 24 }) }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("h2", { className: "sectary-chat-empty-title", children: t("conv.emptyTitle") }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { className: "sectary-chat-empty-hint", children: t("conv.emptyHint") })
      ] }),
      blocks.map((block) => /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "sectary-turn", children: [
        block.messages.map((message) => message.role === "user" ? /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("div", { className: "sectary-chat-user-row", "aria-label": t("conv.you"), children: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("div", { className: "sectary-chat-bubble", children: message.text }) }, `${message.id}:${message.seq ?? "x"}`) : /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: `sectary-chat-assistant${message.state === "error" ? " is-error" : ""}`, "aria-label": t("conv.assistant"), children: [
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "sectary-chat-avatar", "aria-hidden": "true", children: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(SectaryIcon, { size: 16 }) }),
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("div", { className: "sectary-chat-body", children: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Markdown, { className: "sectary-chat-text", text: message.text }) })
        ] }, `${message.id}:${message.seq ?? "x"}`)),
        block.tasks.map((task) => /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "sectary-chat-assistant sectary-chat-cardrow", children: [
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "sectary-chat-avatar is-spacer", "aria-hidden": "true" }),
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("div", { className: "sectary-chat-body sectary-chat-cardwrap", children: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(TaskCard, { task, interactions, call, t, onResolved: onInteractionResolved, onRefresh: onInteractionRefresh, onOpenWorker }) })
        ] }, task.id)),
        block.schedules.map((schedule) => /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "sectary-chat-assistant sectary-chat-cardrow", children: [
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "sectary-chat-avatar is-spacer", "aria-hidden": "true" }),
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("div", { className: "sectary-chat-body sectary-chat-cardwrap", children: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(ScheduleCard, { schedule, t }) })
        ] }, schedule.id))
      ] }, block.key)),
      stream !== null && stream.text !== "" && /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "sectary-chat-assistant sectary-chat-streaming", "aria-label": t("conv.assistant"), children: [
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "sectary-chat-avatar", "aria-hidden": "true", children: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(SectaryIcon, { size: 16 }) }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("div", { className: "sectary-chat-body", children: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Markdown, { className: "sectary-chat-text is-streaming", text: stream.text, streaming: true }) })
      ] }),
      coreInteractions.map((item) => /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("div", { className: "sectary-chat-interaction", children: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(InteractionCard, { item, call, t, onResolved: onInteractionResolved, onRefresh: onInteractionRefresh }) }, item.id))
    ] }) }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "sectary-chat-composer-wrap", children: [
      error !== "" && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { className: "sectary-error sectary-composer-error", role: "alert", children: error }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("form", { className: "sectary-chat-composer", onSubmit, children: [
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
          "textarea",
          {
            className: "sectary-chat-input",
            rows: 1,
            value: draft,
            onChange: (event) => setDraft(event.target.value),
            onKeyDown,
            placeholder: ready ? t("conv.placeholder") : t("state.placeholder"),
            disabled: !ready || sending,
            "aria-label": t("conv.placeholder")
          }
        ),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "sectary-chat-composer-row", children: [
          /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("span", { className: "sectary-chat-chip", children: [
            /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(ShieldGlyph, {}),
            t("conv.dispatchOnly")
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "sectary-chat-composer-actions", children: [
            running && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("button", { type: "button", className: "sectary-chat-stop", disabled: !ready || cancelling, onClick: () => void cancel(), "aria-label": t("conv.stop"), title: t("conv.stop"), children: cancelling ? /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "sectary-chat-stopbusy", children: "…" }) : /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(StopGlyph, {}) }),
            /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("button", { type: "submit", className: "sectary-chat-send", disabled: !ready || sending || draft.trim() === "", "aria-label": t("conv.send"), title: t("conv.send"), children: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(SendGlyph, {}) })
          ] })
        ] })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { className: "sectary-chat-composer-hint", children: t("conv.composerHint") })
    ] })
  ] });
}

// client/locales.ts
var NS = "sectary";
var en = {
  "app.title": "Sectary",
  "app.subtitle": "Personal secretary · arranges DSH sessions for your work",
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
  "conv.emptyTitle": "Give Sectary some work",
  "conv.emptyHint": "Tell Sectary what you need. It dispatches an independent DSH session, supervises the work, and reports back here.",
  "conv.placeholder": "Ask Sectary to arrange work, or check on a running session…",
  "conv.dispatchOnly": "Schedules DSH sessions only",
  "conv.composerHint": "Sectary arranges, supervises, and reports; independent DSH sessions do the work.",
  "conv.workerCard": "Dispatched DSH session",
  "conv.workerLabel": "Independent DSH session",
  "conv.openSession": "Open session",
  "conv.openNative": "Open in DSH",
  "conv.openNativeHint": "Open this Sectary conversation in the native DSH conversation view",
  "conv.taskProgress.pending_dispatch": "Preparing the DSH session…",
  "conv.taskProgress.running": "Working in a DSH session…",
  "conv.taskProgress.waiting_interaction": "Waiting for your response…",
  "conv.taskNoReply": "The session finished without a text reply.",
  "conv.taskFailed": "The DSH session failed.",
  "conv.taskCancelled": "This DSH session was cancelled.",
  "conv.taskOrphaned": "This DSH session is no longer reachable.",
  "conv.taskWaitingHint": "The DSH session is waiting for your response. Open the session to continue.",
  "conv.task.model": "Model",
  "conv.task.agentTeam": "Agent team",
  "conv.task.permissionMode": "Permissions",
  "conv.task.permissionModeValue": "Permissions: {mode}",
  "conv.scheduleCard": "Scheduled arrangement",
  "conv.schedule.next": "Next: {time}",
  "conv.schedule.daily": "Every day",
  "conv.schedule.hourly": "Every hour",
  "conv.schedule.weekly": "Every {days}",
  "conv.schedule.withTime": "{rule} at {time}",
  "conv.scheduleHint": "Sectary dispatches a DSH session when this runs; the outcome returns to this conversation.",
  "conv.weekdaySeparator": ", ",
  "conv.weekday.mon": "Monday",
  "conv.weekday.tue": "Tuesday",
  "conv.weekday.wed": "Wednesday",
  "conv.weekday.thu": "Thursday",
  "conv.weekday.fri": "Friday",
  "conv.weekday.sat": "Saturday",
  "conv.weekday.sun": "Sunday",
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
  "tasks.status.waiting_interaction": "Waiting for your response",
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
  "tokens.intro": "Use these tokens to call the Sectary API from other tools. Keep them private.",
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
  "model.clean": "Matches the current selection",
  "settings.nav": "Sectary",
  "settings.title": "Sectary settings",
  "settings.subtitle": "Model and API for your Sectary secretary",
  "settings.unavailable": "Sectary is currently unavailable. Restore its core in the Sectary conversation before changing these settings."
};
var zh = {
  "app.title": "Sectary",
  "app.subtitle": "私人秘书 · 安排 DSH 会话为你工作",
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
  "conv.emptyTitle": "给 Sectary 安排工作",
  "conv.emptyHint": "告诉我你要做什么。我会派出独立的 DSH 会话执行、监督进展，并在这里向你汇报。",
  "conv.placeholder": "给 Sectary 安排工作，或问问正在进行的会话…",
  "conv.dispatchOnly": "只调度 DSH 会话",
  "conv.composerHint": "Sectary 负责安排、监督与汇报；具体工作由独立的 DSH 会话完成。",
  "conv.workerCard": "已派发的 DSH 会话",
  "conv.workerLabel": "独立 DSH 会话",
  "conv.openSession": "打开会话",
  "conv.openNative": "在 DSH 中打开",
  "conv.openNativeHint": "在 DSH 原生对话界面中打开这段 Sectary 对话",
  "conv.taskProgress.pending_dispatch": "正在准备 DSH 会话…",
  "conv.taskProgress.running": "DSH 会话正在执行…",
  "conv.taskProgress.waiting_interaction": "等待你的回应…",
  "conv.taskNoReply": "工作会话已完成，没有文字回复。",
  "conv.taskFailed": "DSH 会话执行失败。",
  "conv.taskCancelled": "这个 DSH 会话已取消。",
  "conv.taskOrphaned": "这个 DSH 会话已失联。",
  "conv.taskWaitingHint": "工作会话正在等待你的回应，可以打开会话继续。",
  "conv.task.model": "模型",
  "conv.task.agentTeam": "团队协作",
  "conv.task.permissionMode": "权限",
  "conv.task.permissionModeValue": "权限：{mode}",
  "conv.scheduleCard": "定时安排",
  "conv.schedule.next": "下次：{time}",
  "conv.schedule.daily": "每天",
  "conv.schedule.hourly": "每小时",
  "conv.schedule.weekly": "每{days}",
  "conv.schedule.withTime": "{rule} {time}",
  "conv.scheduleHint": "触发时由 Sectary 派发 DSH 会话执行，结果会回到这段对话。",
  "conv.weekdaySeparator": "、",
  "conv.weekday.mon": "周一",
  "conv.weekday.tue": "周二",
  "conv.weekday.wed": "周三",
  "conv.weekday.thu": "周四",
  "conv.weekday.fri": "周五",
  "conv.weekday.sat": "周六",
  "conv.weekday.sun": "周日",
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
  "tasks.status.waiting_interaction": "等待你的回应",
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
  "schedules.status.active": "已启用",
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
  "tokens.intro": "使用这些令牌从其他工具调用 Sectary API。请妥善保管，不要泄露。",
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
  "model.clean": "已与当前选择同步",
  "settings.nav": "Sectary",
  "settings.title": "Sectary 设置",
  "settings.subtitle": "配置 Sectary 的模型与 API",
  "settings.unavailable": "Sectary 当前不可用。请先在 Sectary 对话中恢复核心，再修改这些设置。"
};

// client/settings.tsx
var import_react4 = require("react");

// client/control.tsx
var import_react2 = require("react");
var import_jsx_runtime4 = require("react/jsx-runtime");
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
  return /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "sectary-panel sectary-api-panel", children: [
    /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("section", { className: "sectary-card sectary-api-base", children: [
      /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("div", { className: "sectary-section-head", children: /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("h2", { className: "sectary-section-title", children: t("tokens.title") }) }),
      /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("p", { className: "sectary-hint", children: t("tokens.intro") }),
      /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "sectary-kv", children: [
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "sectary-muted", children: t("tokens.basePath") }),
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("code", { className: "sectary-code", children: SECTARY_API_BASE })
      ] })
    ] }),
    created !== null && /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("section", { className: "sectary-card sectary-token-ready", role: "status", children: [
      /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "sectary-section-head", children: [
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("h2", { className: "sectary-section-title", children: t("tokens.tokenReady") }),
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("button", { type: "button", className: "sectary-btn sectary-btn-ghost sectary-btn-small", onClick: () => {
          setCreated(null);
          setCopied(false);
        }, children: t("common.dismiss") })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("p", { className: "sectary-warning", children: t("tokens.tokenOnce") }),
      /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "sectary-token-row", children: [
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("code", { className: "sectary-token-value", children: created.token }),
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("button", { type: "button", className: "sectary-btn sectary-btn-primary sectary-btn-small", onClick: () => void copy(), children: copied ? t("common.copied") : t("tokens.copy") })
      ] })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("section", { className: "sectary-card", children: [
      /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("h2", { className: "sectary-section-title", children: t("tokens.createTitle") }),
      /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("form", { className: "sectary-form", onSubmit: (event) => void create(event), children: [
        /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("label", { className: "sectary-field", children: [
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "sectary-label", children: t("tokens.labelLabel") }),
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("input", { className: "sectary-input", type: "text", value: label, onChange: (event) => setLabel(event.target.value), placeholder: t("tokens.labelPlaceholder"), disabled: !online || creating })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("fieldset", { className: "sectary-fieldset", children: [
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("legend", { className: "sectary-label", children: t("tokens.scopesLabel") }),
          /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "sectary-row sectary-row-wrap", children: [
            /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("label", { className: "sectary-check", children: [
              /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("input", { type: "checkbox", checked: scopes.read, onChange: (event) => setScopes((prev) => ({ ...prev, read: event.target.checked })), disabled: !online || creating }),
              /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { children: t("tokens.scope.read") })
            ] }),
            /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("label", { className: "sectary-check", children: [
              /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("input", { type: "checkbox", checked: scopes.write, onChange: (event) => setScopes((prev) => ({ ...prev, write: event.target.checked })), disabled: !online || creating }),
              /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { children: t("tokens.scope.write") })
            ] })
          ] })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("div", { className: "sectary-actions", children: /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("button", { type: "submit", className: "sectary-btn sectary-btn-primary", disabled: !online || creating, children: creating ? t("tokens.creating") : t("tokens.create") }) })
      ] })
    ] }),
    error !== "" && /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("p", { className: "sectary-error", role: "alert", children: error }),
    /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "sectary-section-head", children: [
      /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("h2", { className: "sectary-section-title", children: t("tokens.listTitle") }),
      /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("button", { type: "button", className: "sectary-btn sectary-btn-ghost sectary-btn-small", onClick: onRefresh, disabled: !online, children: t("common.refresh") })
    ] }),
    loading && /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("p", { className: "sectary-hint", children: t("tokens.loading") }),
    !loading && tokens.length === 0 && /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("p", { className: "sectary-empty", children: t("tokens.empty") }),
    tokens.map((token) => /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("article", { className: "sectary-card sectary-token", children: [
      /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("header", { className: "sectary-row sectary-row-between", children: [
        /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "sectary-row sectary-row-wrap", children: [
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("h3", { className: "sectary-card-title", children: token.label }),
          token.scopes.map((scope) => /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "sectary-badge", children: t(`tokens.scope.${scope}`) }, scope))
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("button", { type: "button", className: "sectary-btn sectary-btn-danger sectary-btn-small", onClick: () => void revoke(token), disabled: !online || revokingId !== null, children: t("tokens.revoke") })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "sectary-token-meta", children: [
        /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("span", { className: "sectary-muted sectary-small", children: [
          t("tokens.prefix"),
          ":"
        ] }),
        " ",
        /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("code", { className: "sectary-code", children: [
          token.prefix,
          "…"
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("span", { className: "sectary-muted sectary-small", children: [
          t("tokens.createdAt"),
          ": ",
          formatTime(token.createdAt)
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("span", { className: "sectary-muted sectary-small", children: [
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
var import_jsx_runtime5 = require("react/jsx-runtime");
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
  return /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("div", { className: "sectary-panel", children: /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("section", { className: "sectary-card sectary-model", children: [
    /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("div", { className: "sectary-section-head", children: /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("h2", { className: "sectary-section-title", children: t("model.title") }) }),
    /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("p", { className: "sectary-hint", children: t("model.intro") }),
    !available && /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("p", { className: "sectary-warning", children: t("model.unavailableHint") }),
    loading && /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("p", { className: "sectary-hint", children: t("model.loading") }),
    error !== "" && /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("p", { className: "sectary-error", role: "alert", children: error }),
    catalog !== null && /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)(import_jsx_runtime5.Fragment, { children: [
      /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("div", { className: "sectary-kv", children: [
        /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { className: "sectary-muted", children: t("model.current") }),
        /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { className: "sectary-mono", children: selectionLabel(t, catalog.current) })
      ] }),
      catalog.default !== void 0 && /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("div", { className: "sectary-kv", children: [
        /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { className: "sectary-muted", children: t("model.defaultLabel") }),
        /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { className: "sectary-mono", children: selectionLabel(t, catalog.default) })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("p", { className: "sectary-hint", children: t("model.globalHint") }),
      providers.length === 0 && /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("p", { className: "sectary-hint", children: t("model.noProviders") }),
      providers.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("form", { className: "sectary-form", onSubmit: (event) => void save(event), children: [
        /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("div", { className: "sectary-grid-2", children: [
          /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("label", { className: "sectary-field", children: [
            /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { className: "sectary-label", children: t("model.provider") }),
            /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("select", { className: "sectary-select sectary-model-select", "aria-label": t("model.provider"), value: providerId, onChange: (event) => changeProvider(event.target.value), disabled: !editable, children: [
              providerId !== "" && !providers.some((item) => item.id === providerId) && /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("option", { value: providerId, children: providerId }),
              providers.map((provider) => /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("option", { value: provider.id, children: provider.name }, provider.id))
            ] }),
            selectedProvider?.unavailable === true && /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { className: "sectary-warning", children: t("model.providerUnavailable") })
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("label", { className: "sectary-field", children: [
            /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { className: "sectary-label", children: t("model.model") }),
            /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("select", { className: "sectary-select sectary-model-select", "aria-label": t("model.model"), value: modelId, onChange: (event) => changeModel(event.target.value), disabled: !editable || selectedProvider === void 0 || selectedProvider.models.length === 0, children: [
              modelId !== "" && selectedModel === void 0 && /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("option", { value: modelId, children: modelId }),
              selectedProvider?.models.map((model) => /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("option", { value: model.id, children: model.name === model.id ? model.name : `${model.name} (${model.id})` }, model.id))
            ] })
          ] })
        ] }),
        selectedProvider !== void 0 && selectedProvider.models.length === 0 && selectedProvider.unavailable !== true && /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("p", { className: "sectary-hint", children: t("model.noModels") }),
        selectedModel?.description !== void 0 && /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("p", { className: "sectary-hint", children: selectedModel.description }),
        /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("div", { className: "sectary-field", children: [
          reasoning !== void 0 && efforts.length > 0 ? /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("label", { className: "sectary-field", children: [
            /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { className: "sectary-label", children: t("model.reasoning") }),
            /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("select", { className: "sectary-select sectary-model-select", "aria-label": t("model.reasoning"), value: effort, onChange: (event) => setEffort(event.target.value), disabled: !editable, children: [
              /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("option", { value: "", children: t("model.followDefaultEffort") }),
              effort !== "" && !efforts.some((item) => item.id === effort) && /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("option", { value: effort, children: effort }),
              efforts.map((item) => /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("option", { value: item.id, children: item.name }, item.id))
            ] })
          ] }) : /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)(import_jsx_runtime5.Fragment, { children: [
            /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { className: "sectary-label", children: t("model.reasoning") }),
            /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("p", { className: "sectary-hint", children: selectedModel?.reasoningUnavailable === true ? t("model.reasoningUnavailable") : t("model.noReasoning") })
          ] }),
          reasoning !== void 0 && defaultEffortLabel !== void 0 && /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { className: "sectary-hint", children: t("model.defaultEffort", { effort: defaultEffortLabel }) })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("div", { className: "sectary-row sectary-row-between sectary-row-wrap", children: [
          /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { className: "sectary-muted sectary-small", children: dirty ? t("model.unsaved") : t("model.clean") }),
          /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("div", { className: "sectary-actions", children: [
            /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("button", { type: "button", className: "sectary-btn sectary-btn-ghost", onClick: reload, disabled: !online || loading || saving, children: t("model.reload") }),
            /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("button", { type: "submit", className: "sectary-btn sectary-btn-primary", disabled: !editable || !hasSelection || !dirty, children: saving ? t("model.saving") : t("model.save") })
          ] })
        ] })
      ] })
    ] })
  ] }) });
}

// client/settings.tsx
var import_jsx_runtime6 = require("react/jsx-runtime");
function SectarySettings({ bridge, t }) {
  const [phase, setPhase] = (0, import_react4.useState)(() => bridge.getConnectionState());
  const [revision, setRevision] = (0, import_react4.useState)({ status: 0, model: 0, tokens: 0 });
  const [status, setStatus] = (0, import_react4.useState)(null);
  const [statusError, setStatusError] = (0, import_react4.useState)("");
  const [notice, setNotice] = (0, import_react4.useState)(null);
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
  const bump = (0, import_react4.useCallback)((section) => {
    setRevision((previous) => ({ ...previous, [section]: previous[section] + 1 }));
  }, []);
  (0, import_react4.useEffect)(() => {
    if (!online) return;
    const abort = new AbortController();
    setStatusError("");
    call("status.get", {}, abort.signal).then((value) => {
      if (!abort.signal.aborted) setStatus(value);
    }).catch((err) => {
      if (abort.signal.aborted || isAbort(err)) return;
      setStatusError(errorText(err, t));
    });
    return () => abort.abort();
  }, [online, revision.status, call, t]);
  const onNotice = (0, import_react4.useCallback)((text) => setNotice({ tone: "ok", text }), []);
  const refreshModel = (0, import_react4.useCallback)(() => {
    bump("model");
    bump("status");
  }, [bump]);
  const refreshTokens = (0, import_react4.useCallback)(() => bump("tokens"), [bump]);
  const ready = status?.state === "ready";
  const stateLabel = t(`status.state.${status?.state ?? "starting"}`);
  return /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { className: "sectary-root sectary-settings", "aria-label": t("settings.title"), children: [
    /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("header", { className: "sectary-settings-header", children: [
      /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { className: "sectary-shared-identity", children: [
        /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { className: "sectary-shared-mark", "aria-hidden": "true", children: /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(SectaryIcon, { size: 19 }) }),
        /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { children: [
          /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { className: "sectary-settings-name", children: t("app.title") }),
          /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { className: "sectary-settings-subtitle", children: t("settings.subtitle") })
        ] })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("span", { className: `sectary-status${online && ready ? " is-ready" : ""}`, title: t("status.connection"), children: [
        /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { className: "sectary-status-dot", "aria-hidden": "true" }),
        !online ? t(`conn.${shownPhase}`) : status === null ? t("state.loading") : stateLabel
      ] })
    ] }),
    !online && /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { className: "sectary-banner sectary-banner-warn", role: "status", children: t("notice.offline") }),
    online && statusError !== "" && /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { className: "sectary-banner sectary-banner-error", role: "alert", children: [
      /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("span", { children: [
        t("status.loadError"),
        ": ",
        statusError
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("button", { type: "button", className: "sectary-btn sectary-btn-ghost sectary-btn-small", onClick: () => bump("status"), children: t("common.retry") })
    ] }),
    status?.state === "unavailable" && /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { className: "sectary-banner sectary-banner-error", role: "alert", children: t("settings.unavailable") }),
    /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { className: "sectary-settings-body", children: status === null && online ? /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("p", { className: "sectary-hint", children: t("state.loading") }) : /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)(import_jsx_runtime6.Fragment, { children: [
      /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(ModelPanel, { call, t, online, available: ready, revision: revision.model, onNotice, onRefresh: refreshModel }),
      /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(ApiPanel, { call, t, online, revision: revision.tokens, onNotice, onRefresh: refreshTokens })
    ] }) }),
    notice !== null && /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { className: `sectary-toast sectary-toast-${notice.tone}`, role: "status", children: [
      /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { children: notice.text }),
      /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("button", { type: "button", className: "sectary-toast-close", "aria-label": t("common.dismiss"), onClick: () => setNotice(null), children: "×" })
    ] })
  ] });
}

// client/index.tsx
var import_jsx_runtime7 = require("react/jsx-runtime");
var CONTENT_SECTIONS = /* @__PURE__ */ new Set(["conversation", "tasks", "schedules", "interactions"]);
var inject = ["slots", "locale", "connection", "uiWorkspace"];
function SectaryPage({ t, bridge }) {
  const [phase, setPhase] = (0, import_react5.useState)(() => bridge.getConnectionState());
  const [rev, setRev] = (0, import_react5.useState)({ status: 0, conversation: 0, interactions: 0 });
  const [status, setStatus] = (0, import_react5.useState)(null);
  const [statusLoading, setStatusLoading] = (0, import_react5.useState)(true);
  const [statusError, setStatusError] = (0, import_react5.useState)("");
  const [resetting, setResetting] = (0, import_react5.useState)(false);
  const [interactions, setInteractions] = (0, import_react5.useState)([]);
  const [stream, setStream] = (0, import_react5.useState)(null);
  const [notice, setNotice] = (0, import_react5.useState)(null);
  const cursorRef = (0, import_react5.useRef)(void 0);
  const online = phase !== "disconnected" && phase !== "connecting";
  const shownPhase = phase ?? "connecting";
  (0, import_react5.useEffect)(() => bridge.subscribeConnectionState(() => setPhase(bridge.getConnectionState())), [bridge]);
  (0, import_react5.useEffect)(() => {
    if (notice === null) return;
    const timer = window.setTimeout(() => setNotice(null), 5500);
    return () => window.clearTimeout(timer);
  }, [notice]);
  const call = (0, import_react5.useCallback)(async (operation, payload, signal) => {
    const result = await bridge.rpcCall(operation, payload, signal);
    if (!result.ok) throw new RpcCallError(result.error.code, result.error.message);
    return result.value;
  }, [bridge]);
  const bump = (0, import_react5.useCallback)((sections) => {
    setRev((previous) => {
      const targets = sections.length === 0 ? [...CONTENT_SECTIONS, "status"] : sections;
      const next = { ...previous };
      let changed = false;
      if (targets.includes("status")) {
        next.status += 1;
        changed = true;
      }
      if (targets.some((section) => CONTENT_SECTIONS.has(section))) {
        next.conversation += 1;
        changed = true;
      }
      if (targets.includes("interactions") || targets.includes("conversation")) {
        next.interactions += 1;
        changed = true;
      }
      return changed ? next : previous;
    });
  }, []);
  (0, import_react5.useEffect)(() => {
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
  (0, import_react5.useEffect)(() => {
    if (!online) return;
    const abort = new AbortController();
    call("interactions.list", {}, abort.signal).then((list) => {
      if (!abort.signal.aborted) setInteractions(list);
    }).catch(() => void 0);
    return () => abort.abort();
  }, [online, rev.interactions, call]);
  (0, import_react5.useEffect)(() => {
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
  const refreshStatus = (0, import_react5.useCallback)(() => bump(["status"]), [bump]);
  const refreshConversation = (0, import_react5.useCallback)(() => bump(["conversation"]), [bump]);
  const refreshInteractions = (0, import_react5.useCallback)(() => bump(["interactions", "conversation", "tasks"]), [bump]);
  const clearStream = (0, import_react5.useCallback)(() => setStream(null), []);
  const handleResolved = (0, import_react5.useCallback)((id) => setInteractions((previous) => previous.filter((item) => item.id !== id)), []);
  const openWorker = (0, import_react5.useCallback)((sessionId) => bridge.openWorkerSession(sessionId), [bridge]);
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
  return /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("section", { className: "sectary-root sectary-chat", "aria-label": t("app.title"), children: [
    /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("header", { className: "sectary-chat-header", children: [
      /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "sectary-shared-identity", children: [
        /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { className: "sectary-shared-mark", "aria-hidden": "true", children: /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(SectaryIcon, { size: 19 }) }),
        /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { children: [
          /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { className: "sectary-chat-name", children: t("app.title") }),
          /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { className: "sectary-chat-role", children: t("app.subtitle") })
        ] })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "sectary-chat-header-meta", children: [
        online && ready && status?.sessionId !== void 0 && /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("button", { type: "button", className: "sectary-native-link", onClick: () => bridge.openWorkerSession(status.sessionId), title: t("conv.openNativeHint"), "aria-label": t("conv.openNativeHint"), children: [
          /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("svg", { width: "12", height: "12", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true", children: /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("path", { d: "M7 17 17 7M9 7h8v8" }) }),
          /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { children: t("conv.openNative") })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("span", { className: `sectary-status${online && ready ? " is-ready" : ""}`, title: `${t("status.connection")} · ${stateLabel}${status === null ? "" : ` · v${status.version}`}`, children: [
          /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { className: "sectary-status-dot", "aria-hidden": "true" }),
          !online ? t(`conn.${shownPhase}`) : status === null && statusLoading ? t("state.loading") : stateLabel
        ] })
      ] })
    ] }),
    !online && /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { className: "sectary-banner sectary-banner-warn", role: "status", children: t("notice.offline") }),
    online && statusError !== "" && /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "sectary-banner sectary-banner-error", role: "alert", children: [
      /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("span", { children: [
        t("status.loadError"),
        ": ",
        statusError
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("button", { type: "button", className: "sectary-btn sectary-btn-ghost sectary-btn-small", onClick: refreshStatus, children: t("common.retry") })
    ] }),
    status?.state === "unavailable" && /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("section", { className: "sectary-banner sectary-banner-error sectary-unavailable", role: "alert", children: [
      /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { children: [
        /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("strong", { children: t("status.unavailableTitle") }),
        /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("p", { children: [
          t("status.unavailableHint"),
          status.error !== void 0 ? ` ${status.error}.` : ""
        ] })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("button", { type: "button", className: "sectary-btn sectary-btn-danger", onClick: () => void resetCore(), disabled: !online || resetting, children: resetting ? t("status.resetting") : t("status.resetConfirmAction") })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
      ConversationPanel,
      {
        call,
        t,
        online,
        available: ready,
        unavailable: status?.state === "unavailable",
        revision: rev.conversation,
        stream,
        onStreamClear: clearStream,
        onRefresh: refreshConversation,
        interactions,
        onInteractionResolved: handleResolved,
        onInteractionRefresh: refreshInteractions,
        onOpenWorker: openWorker
      }
    ),
    notice !== null && /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: `sectary-toast sectary-toast-${notice.tone}`, role: "status", children: [
      /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { children: notice.text }),
      /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("button", { type: "button", className: "sectary-toast-close", "aria-label": t("common.dismiss"), onClick: () => setNotice(null), children: "×" })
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
  ctx.effect(() => ctx.slots.inject("settings.section", () => ctx.slots.register({
    name: "settings.section",
    id: SECTARY_ID,
    order: 30,
    label: () => t("settings.nav"),
    locale: NS,
    inject: () => ({ bridge })
  }, SectarySettings)), "sectary: settings section");
  ctx.effect(() => ctx.slots.inject("settings.section.icon", () => ctx.slots.register({
    name: "settings.section.icon",
    id: SECTARY_ID,
    locale: NS
  }, SectaryIcon)), "sectary: settings icon");
}

    return module.exports
  },
  meta: () => ({
    stylesheets: {
      'client/styles.css': { text: () => ".sectary-root {\n  --s-bg: var(--dsw-alias-bg-base, #ffffff);\n  --s-panel: var(--dsw-alias-bg-layer-1, #f8fafc);\n  --s-text: var(--dsw-alias-label-primary, #0f172a);\n  --s-muted: var(--dsw-alias-label-secondary, #64748b);\n  --s-border: var(--dsw-alias-border-l2, rgba(148, 163, 184, 0.3));\n  --s-accent: var(--dsw-alias-brand-primary, #2563eb);\n  --s-accent-soft: color-mix(in srgb, var(--s-accent) 12%, transparent);\n  --s-on-accent: var(--dsw-alias-label-primary-foreground, #ffffff);\n  --s-danger: var(--dsw-alias-state-error-primary, #dc2626);\n  --s-success: var(--dsw-alias-state-success-primary, #16a34a);\n  --s-warn: var(--dsw-alias-state-warn-primary, #d97706);\n  --s-danger-text: color-mix(in srgb, var(--s-danger) 50%, var(--s-text));\n  --s-success-text: color-mix(in srgb, var(--s-success) 50%, var(--s-text));\n  --s-warn-text: color-mix(in srgb, var(--s-warn) 50%, var(--s-text));\n  position: relative;\n  box-sizing: border-box;\n  display: flex;\n  flex-direction: column;\n  width: 100%;\n  height: 100%;\n  min-height: 0;\n  padding: 0 24px 20px;\n  overflow: hidden;\n  background: var(--s-bg);\n  color: var(--s-text);\n  font-family: inherit;\n  font-size: 14px;\n  line-height: 1.5;\n}\n.sectary-root *, .sectary-root *::before, .sectary-root *::after { box-sizing: border-box; }\n.sectary-root :where(button, input, textarea, select) { font: inherit; color: inherit; }\n.sectary-root :where(button) { background: transparent; }\n.sectary-root button { cursor: pointer; }\n.sectary-root button:disabled { cursor: not-allowed; }\n.sectary-root :focus-visible { outline: 2px solid var(--s-accent); outline-offset: 2px; }\n.sectary-header { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px 18px; padding: 18px 0 10px; flex-shrink: 0; }\n.sectary-brand { display: flex; align-items: center; gap: 12px; min-width: 0; }\n.sectary-logo { display: inline-flex; align-items: center; justify-content: center; width: 38px; height: 38px; border-radius: 11px; background: var(--s-accent); color: var(--s-on-accent); flex-shrink: 0; }\n.sectary-title { margin: 0; font-size: 18px; font-weight: 650; letter-spacing: 0.01em; line-height: 1.25; }\n.sectary-subtitle { margin: 2px 0 0; font-size: 12px; color: var(--s-muted); }\n.sectary-header-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }\n.sectary-version { font-size: 12px; color: var(--s-muted); }\n.sectary-pill { display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px; border-radius: 999px; border: 1px solid var(--s-border); background: var(--s-panel); font-size: 12px; font-weight: 500; line-height: 1.4; white-space: nowrap; }\n.sectary-dot { display: inline-block; width: 7px; height: 7px; border-radius: 50%; background: var(--s-muted); flex-shrink: 0; }\n.sectary-pill-state.is-ready .sectary-dot, .sectary-pill.is-conn-connected .sectary-dot, .sectary-pill.is-ready .sectary-dot { background: var(--s-success); }\n.sectary-pill-state.is-starting .sectary-dot, .sectary-pill.is-conn-connecting .sectary-dot { background: var(--s-warn); }\n.sectary-pill-state.is-unavailable .sectary-dot, .sectary-pill.is-conn-disconnected .sectary-dot { background: var(--s-danger); }\n.sectary-details { flex-shrink: 0; margin: 2px 0 0; font-size: 12px; color: var(--s-muted); }\n.sectary-details summary { width: fit-content; cursor: pointer; padding: 2px 4px; border-radius: 5px; }\n.sectary-dl { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 4px 14px; margin: 8px 0 0; padding: 10px 12px; border: 1px solid var(--s-border); border-radius: 10px; background: var(--s-panel); }\n.sectary-dl dt { font-weight: 500; }\n.sectary-dl dd { margin: 0; overflow-wrap: anywhere; min-width: 0; }\n.sectary-banner { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px 14px; flex-shrink: 0; margin-top: 10px; padding: 10px 14px; border: 1px solid var(--s-border); border-radius: 10px; background: var(--s-panel); font-size: 13px; overflow-wrap: anywhere; }\n.sectary-banner p { margin: 4px 0 0; color: var(--s-muted); font-size: 12px; }\n.sectary-banner strong { font-weight: 600; }\n.sectary-banner-warn { border-color: color-mix(in srgb, var(--s-warn) 40%, var(--s-border)); background: color-mix(in srgb, var(--s-warn) 8%, var(--s-panel)); }\n.sectary-banner-error { border-color: color-mix(in srgb, var(--s-danger) 40%, var(--s-border)); background: color-mix(in srgb, var(--s-danger) 8%, var(--s-panel)); }\n.sectary-unavailable { align-items: flex-start; }\n.sectary-tabs { display: flex; gap: 2px; flex-shrink: 0; margin-top: 10px; border-bottom: 1px solid var(--s-border); overflow-x: auto; scrollbar-width: thin; }\n.sectary-tab { display: inline-flex; align-items: center; gap: 4px; padding: 9px 14px; border: none; border-bottom: 2px solid transparent; border-radius: 8px 8px 0 0; background: transparent; color: var(--s-muted); font-size: 13px; font-weight: 500; white-space: nowrap; }\n.sectary-tab:hover { color: var(--s-text); background: var(--s-panel); }\n.sectary-tab.is-active { color: var(--s-text); border-bottom-color: var(--s-accent); background: var(--s-accent-soft); }\n.sectary-tab-count { display: inline-flex; align-items: center; justify-content: center; min-width: 18px; height: 18px; padding: 0 5px; border-radius: 999px; border: 1px solid color-mix(in srgb, var(--s-warn) 35%, var(--s-border)); background: color-mix(in srgb, var(--s-warn) 14%, var(--s-panel)); color: var(--s-warn-text); font-size: 11px; font-weight: 600; line-height: 1; }\n.sectary-content { flex: 1; min-height: 0; display: flex; flex-direction: column; padding-top: 14px; overflow: hidden; }\n.sectary-panel { flex: 1; min-height: 0; display: flex; flex-direction: column; gap: 12px; overflow-y: auto; padding: 2px 4px 12px 2px; }\n.sectary-conversation { flex: 1; min-height: 0; display: flex; flex-direction: column; gap: 10px; }\n.sectary-interactions { display: flex; flex-direction: column; gap: 12px; }\n.sectary-interactions-inline { display: flex; flex-direction: column; gap: 10px; flex-shrink: 0; max-height: 44%; overflow-y: auto; padding: 2px 4px 2px 2px; }\n.sectary-interactions-inline .sectary-card { flex-shrink: 0; }\n.sectary-section-head { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 8px; }\n.sectary-section-title { margin: 0 auto 0 0; font-size: 13px; font-weight: 600; letter-spacing: 0.01em; }\n.sectary-card .sectary-section-head .sectary-section-title, .sectary-card .sectary-section-title { margin-right: auto; }\n.sectary-card-title { margin: 0; font-size: 14px; font-weight: 600; overflow-wrap: anywhere; min-width: 0; }\n.sectary-row { display: flex; align-items: center; gap: 8px; min-width: 0; }\n.sectary-row-wrap { flex-wrap: wrap; }\n.sectary-row-between { justify-content: space-between; }\n.sectary-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }\n.sectary-actions-end { margin-left: auto; }\n.sectary-card { display: flex; flex-direction: column; gap: 10px; flex-shrink: 0; padding: 14px; border: 1px solid var(--s-border); border-radius: 12px; background: var(--s-panel); min-width: 0; }\n.sectary-card-accent { border-color: color-mix(in srgb, var(--s-accent) 55%, var(--s-border)); }\n.sectary-task.is-open { border-color: color-mix(in srgb, var(--s-accent) 45%, var(--s-border)); }\n.sectary-form { display: flex; flex-direction: column; gap: 10px; }\n.sectary-field { display: flex; flex-direction: column; gap: 4px; min-width: 0; }\n.sectary-label { font-size: 12px; font-weight: 500; color: var(--s-muted); }\n.sectary-fieldset { margin: 0; padding: 0; border: none; min-width: 0; display: flex; flex-direction: column; gap: 4px; }\n.sectary-fieldset legend { padding: 0; }\n.sectary-field-inline { display: inline-flex; align-items: center; gap: 6px; max-width: 100%; }\n.sectary-grid-2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }\n.sectary-check { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; cursor: pointer; }\n.sectary-check input { width: 15px; height: 15px; accent-color: var(--s-accent); }\n.sectary-input, .sectary-textarea, .sectary-select { width: 100%; min-width: 0; padding: 8px 10px; border: 1px solid var(--s-border); border-radius: 8px; background: var(--s-bg); color: var(--s-text); outline: none; transition: border-color 0.12s ease, box-shadow 0.12s ease; }\n.sectary-input:hover:not(:disabled), .sectary-textarea:hover:not(:disabled), .sectary-select:hover:not(:disabled) { border-color: color-mix(in srgb, var(--s-accent) 45%, var(--s-border)); }\n.sectary-input:focus, .sectary-textarea:focus, .sectary-select:focus { border-color: var(--s-accent); box-shadow: 0 0 0 2px var(--s-accent-soft); }\n.sectary-input:disabled, .sectary-textarea:disabled, .sectary-select:disabled { opacity: 0.55; }\n.sectary-input::placeholder, .sectary-textarea::placeholder { color: var(--s-muted); opacity: 1; }\n.sectary-textarea { resize: vertical; min-height: 72px; line-height: 1.55; }\n.sectary-select { width: auto; max-width: 100%; }\n.sectary-select-small { width: auto; padding: 3px 8px; border-radius: 6px; font-size: 12px; }\n.sectary-model-select { width: 100%; }\n.sectary-model .sectary-warning { display: block; }\n.sectary-composer-input { resize: none; min-height: 72px; }\n.sectary-mono { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }\n.sectary-btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; padding: 7px 12px; border: 1px solid var(--s-border); border-radius: 8px; background: var(--s-bg); color: var(--s-text); font-size: 13px; font-weight: 500; line-height: 1.4; white-space: nowrap; transition: border-color 0.12s ease, opacity 0.12s ease; }\n.sectary-btn:hover:not(:disabled) { border-color: var(--s-accent); background: var(--s-accent-soft); }\n.sectary-btn:disabled { opacity: 0.5; }\n.sectary-btn-primary { background: var(--s-accent); border-color: transparent; color: var(--s-on-accent); }\n.sectary-btn-primary:hover:not(:disabled) { border-color: transparent; background: color-mix(in srgb, var(--s-accent) 88%, var(--s-text)); }\n.sectary-btn-primary:disabled { opacity: 1; background: var(--s-panel); color: var(--s-muted); border-color: var(--s-border); }\n.sectary-btn-danger { color: var(--s-danger-text); border-color: color-mix(in srgb, var(--s-danger) 35%, var(--s-border)); background: transparent; }\n.sectary-btn-danger:hover:not(:disabled) { border-color: var(--s-danger); background: color-mix(in srgb, var(--s-danger) 10%, transparent); }\n.sectary-btn-ghost { background: transparent; border-color: transparent; color: var(--s-muted); }\n.sectary-btn-ghost:hover:not(:disabled) { color: var(--s-text); background: var(--s-panel); border-color: var(--s-border); }\n.sectary-btn-small { padding: 4px 8px; border-radius: 6px; font-size: 12px; }\n.sectary-badge { display: inline-flex; align-items: center; padding: 2px 8px; border: 1px solid var(--s-border); border-radius: 999px; background: var(--s-bg); font-size: 11px; font-weight: 500; line-height: 1.45; white-space: nowrap; color: var(--s-muted); }\n.sectary-badge.is-running, .sectary-badge.is-pending_dispatch { color: var(--s-accent); border-color: color-mix(in srgb, var(--s-accent) 40%, var(--s-border)); background: var(--s-accent-soft); }\n.sectary-badge.is-completed, .sectary-badge.is-active { color: var(--s-success-text); border-color: color-mix(in srgb, var(--s-success) 40%, var(--s-border)); background: color-mix(in srgb, var(--s-success) 9%, transparent); }\n.sectary-badge.is-failed { color: var(--s-danger-text); border-color: color-mix(in srgb, var(--s-danger) 40%, var(--s-border)); background: color-mix(in srgb, var(--s-danger) 9%, transparent); }\n.sectary-badge.is-waiting_interaction, .sectary-badge.is-paused, .sectary-badge.is-orphaned { color: var(--s-warn-text); border-color: color-mix(in srgb, var(--s-warn) 45%, var(--s-border)); background: color-mix(in srgb, var(--s-warn) 10%, transparent); }\n.sectary-badge.is-cancelled, .sectary-badge.is-ended { color: var(--s-muted); }\n.sectary-tag { display: inline-flex; align-items: center; padding: 2px 8px; border-radius: 6px; background: var(--s-accent-soft); color: var(--s-accent); font-size: 11px; font-weight: 600; white-space: nowrap; }\n.sectary-count { font-size: 12px; color: var(--s-muted); }\n.sectary-muted { color: var(--s-muted); }\n.sectary-small { font-size: 12px; }\n.sectary-hint { margin: 0; padding: 6px 2px; color: var(--s-muted); font-size: 13px; overflow-wrap: anywhere; }\n.sectary-empty { margin: 0; padding: 22px 16px; display: flex; flex-direction: column; align-items: center; gap: 6px; text-align: center; color: var(--s-muted); background: var(--s-panel); border: 1px dashed var(--s-border); border-radius: 12px; font-size: 13px; }\n.sectary-empty-title { margin: 0; font-size: 14px; font-weight: 600; color: var(--s-text); }\n.sectary-conversation-empty { margin: auto; width: min(440px, 100%); }\n.sectary-error { margin: 0; color: var(--s-danger-text); font-size: 13px; white-space: pre-wrap; overflow-wrap: anywhere; }\n.sectary-warning { margin: 0; padding: 7px 10px; border: 1px solid color-mix(in srgb, var(--s-warn) 40%, var(--s-border)); border-radius: 8px; background: color-mix(in srgb, var(--s-warn) 8%, transparent); color: var(--s-warn-text); font-size: 12px; overflow-wrap: anywhere; }\n.sectary-pre { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; font-size: 13px; }\n.sectary-code { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12px; padding: 1px 5px; border: 1px solid var(--s-border); border-radius: 5px; background: var(--s-bg); overflow-wrap: anywhere; }\n.sectary-kv { display: flex; flex-direction: column; gap: 3px; min-width: 0; }\n.sectary-kv > .sectary-muted { font-size: 11px; font-weight: 600; letter-spacing: 0.04em; text-transform: uppercase; }\n.sectary-messages { flex: 1; min-height: 0; display: flex; flex-direction: column; gap: 12px; overflow-y: auto; padding: 2px 4px 8px 2px; scrollbar-width: thin; }\n.sectary-load-older { align-self: center; flex-shrink: 0; }\n.sectary-msg { flex-shrink: 0; max-width: 90%; padding: 10px 12px; border: 1px solid var(--s-border); border-radius: 12px; background: var(--s-panel); min-width: 0; }\n.sectary-msg-user { align-self: flex-end; max-width: 80%; background: var(--s-accent); border-color: transparent; color: var(--s-on-accent); }\n.sectary-msg-assistant { align-self: flex-start; }\n.sectary-msg-tool { align-self: stretch; max-width: 100%; border-style: dashed; background: transparent; }\n.sectary-msg-streaming { border-color: var(--s-accent); }\n.sectary-msg.is-error { border-color: color-mix(in srgb, var(--s-danger) 55%, var(--s-border)); }\n.sectary-msg-head { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; margin-bottom: 5px; font-size: 11px; color: var(--s-muted); }\n.sectary-msg-user .sectary-msg-head { color: color-mix(in srgb, var(--s-on-accent) 82%, transparent); }\n.sectary-msg-role { font-weight: 600; letter-spacing: 0.02em; }\n.sectary-msg-time { margin-left: auto; opacity: 0.8; white-space: nowrap; }\n.sectary-msg-toolname { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; color: var(--s-text); overflow-wrap: anywhere; }\n.sectary-msg-body { white-space: pre-wrap; overflow-wrap: anywhere; word-break: break-word; font-size: 14px; }\n.sectary-tool-status { padding: 0 5px; border-radius: 4px; border: 1px solid var(--s-border); font-size: 10px; }\n.sectary-tool-status.is-done { color: var(--s-success-text); border-color: color-mix(in srgb, var(--s-success) 40%, var(--s-border)); }\n.sectary-tool-status.is-error { color: var(--s-danger-text); border-color: color-mix(in srgb, var(--s-danger) 40%, var(--s-border)); }\n.sectary-tool-status.is-running { color: var(--s-accent); border-color: color-mix(in srgb, var(--s-accent) 40%, var(--s-border)); }\n.sectary-composer-wrap { flex-shrink: 0; display: flex; flex-direction: column; gap: 8px; padding-top: 10px; border-top: 1px solid var(--s-border); }\n.sectary-composer { display: flex; flex-direction: column; gap: 8px; }\n.sectary-composer-bar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; }\n.sectary-running { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; color: var(--s-accent); }\n.sectary-running .sectary-dot { background: var(--s-accent); animation: sectary-pulse 1.2s ease-in-out infinite; }\n.sectary-interaction { gap: 8px; border-color: color-mix(in srgb, var(--s-warn) 38%, var(--s-border)); background: color-mix(in srgb, var(--s-warn) 5%, var(--s-panel)); }\n.sectary-interaction-head { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; font-size: 12px; }\n.sectary-interaction-title { margin: 0; font-size: 14px; font-weight: 600; overflow-wrap: anywhere; }\n.sectary-interaction-text { margin: 0; font-size: 13px; white-space: pre-wrap; overflow-wrap: anywhere; }\n.sectary-question { display: flex; flex-direction: column; gap: 6px; padding-top: 8px; border-top: 1px solid var(--s-border); }\n.sectary-question-header { font-size: 11px; font-weight: 600; color: var(--s-muted); text-transform: uppercase; letter-spacing: 0.04em; }\n.sectary-question-text { font-size: 13px; font-weight: 600; overflow-wrap: anywhere; }\n.sectary-options { display: flex; flex-direction: column; gap: 6px; }\n.sectary-option { display: flex; align-items: flex-start; gap: 8px; width: 100%; padding: 8px 10px; border: 1px solid var(--s-border); border-radius: 8px; background: var(--s-bg); color: var(--s-text); text-align: left; font-size: 13px; }\n.sectary-option:hover:not(:disabled) { border-color: var(--s-accent); }\n.sectary-option.is-active { border-color: var(--s-accent); background: var(--s-accent-soft); }\n.sectary-option:disabled { opacity: 0.55; }\n.sectary-option-mark { display: inline-flex; align-items: center; justify-content: center; width: 16px; height: 16px; margin-top: 2px; flex-shrink: 0; border: 1px solid var(--s-border); border-radius: 4px; background: var(--s-panel); color: var(--s-on-accent); font-size: 11px; line-height: 1; }\n.sectary-option.is-active .sectary-option-mark { border-color: transparent; background: var(--s-accent); }\n.sectary-option-label { display: block; overflow-wrap: anywhere; }\n.sectary-option-desc { display: block; margin-top: 2px; font-size: 12px; color: var(--s-muted); overflow-wrap: anywhere; }\n.sectary-task-detail { display: flex; flex-direction: column; gap: 10px; padding-top: 10px; border-top: 1px solid var(--s-border); }\n.sectary-followup { display: flex; flex-direction: column; gap: 8px; padding-top: 10px; border-top: 1px dashed var(--s-border); }\n.sectary-advanced-toggle { align-self: flex-start; padding-left: 0; }\n.sectary-soul-editor { min-height: 280px; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 13px; line-height: 1.55; }\n.sectary-bytes { margin-left: auto; font-size: 12px; color: var(--s-muted); white-space: nowrap; }\n.sectary-bytes.is-over { color: var(--s-danger-text); font-weight: 600; }\n.sectary-soul-bar { padding-top: 8px; border-top: 1px solid var(--s-border); }\n.sectary-token-ready { border-color: color-mix(in srgb, var(--s-accent) 55%, var(--s-border)); }\n.sectary-token-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }\n.sectary-token-value { flex: 1; min-width: 0; padding: 8px 10px; border: 1px solid var(--s-border); border-radius: 8px; background: var(--s-bg); font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12px; overflow-wrap: anywhere; user-select: all; }\n.sectary-token-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; font-size: 12px; }\n.sectary-toast { position: absolute; right: 24px; bottom: 24px; z-index: 20; display: flex; align-items: flex-start; gap: 10px; max-width: min(440px, calc(100% - 48px)); padding: 10px 12px 10px 14px; border-radius: 10px; background: var(--s-text); color: var(--s-bg); box-shadow: 0 10px 28px color-mix(in srgb, var(--s-text) 22%, transparent); font-size: 13px; overflow-wrap: anywhere; }\n.sectary-toast-ok { border-left: 4px solid var(--s-success); }\n.sectary-toast-error { border-left: 4px solid var(--s-danger); }\n.sectary-toast-close { flex-shrink: 0; padding: 0 2px; border: none; background: transparent; color: inherit; font-size: 17px; line-height: 1.2; opacity: 0.75; }\n.sectary-toast-close:hover { opacity: 1; }\n@keyframes sectary-pulse { 0%, 100% { opacity: 0.35; } 50% { opacity: 1; } }\n@media (max-width: 720px) {\n  .sectary-root { padding: 0 12px 12px; }\n  .sectary-header { padding-top: 12px; }\n  .sectary-grid-2 { grid-template-columns: minmax(0, 1fr); }\n  .sectary-msg, .sectary-msg-user { max-width: 100%; }\n  .sectary-toast { right: 12px; bottom: 12px; max-width: calc(100% - 24px); }\n  .sectary-interactions-inline { max-height: 50%; }\n}\n@media (max-width: 480px) {\n  .sectary-title { font-size: 16px; }\n  .sectary-tab { padding: 8px 10px; }\n  .sectary-card { padding: 12px; }\n  .sectary-btn { padding: 6px 10px; }\n}\n@media (prefers-reduced-motion: reduce) {\n  .sectary-root * { transition: none !important; animation: none !important; }\n}\n\n\n.sectary-root.sectary-chat { padding: 0; }\n.sectary-chat-header { flex: none; display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 0 28px; min-height: 62px; border-bottom: 1px solid color-mix(in srgb, var(--s-text) 7%, transparent); }\n.sectary-shared-identity { display: flex; align-items: center; gap: 11px; min-width: 0; }\n.sectary-shared-mark { display: inline-flex; align-items: center; justify-content: center; width: 32px; height: 32px; flex: none; border-radius: 9px; background: var(--s-accent); color: var(--s-on-accent); }\n.sectary-chat-name, .sectary-settings-name { font-size: 16px; font-weight: 650; line-height: 1.2; letter-spacing: 0.005em; }\n.sectary-chat-role, .sectary-settings-subtitle { margin-top: 2px; font-size: 11px; line-height: 1.35; color: var(--s-muted); }\n.sectary-status { display: inline-flex; align-items: center; gap: 6px; flex: none; font-size: 12px; color: var(--s-muted); white-space: nowrap; }\n.sectary-status-dot { width: 7px; height: 7px; flex: none; border-radius: 50%; background: var(--s-muted); }\n.sectary-status.is-ready .sectary-status-dot { background: var(--s-success); }\n.sectary-chat-header-meta { display: flex; align-items: center; gap: 12px; flex: none; }\n.sectary-native-link { display: inline-flex; align-items: center; gap: 4px; padding: 4px 7px; border: none; border-radius: 7px; background: transparent; color: color-mix(in srgb, var(--s-accent) 78%, var(--s-text)); font-size: 11.5px; font-weight: 550; line-height: 1.4; white-space: nowrap; }\n.sectary-root .sectary-native-link:hover { background: var(--s-accent-soft); color: var(--s-text); }\n.sectary-chat > .sectary-banner, .sectary-settings > .sectary-banner { flex-shrink: 0; margin: 10px 28px 0; }\n.sectary-conversation { gap: 0; }\n.sectary-thread { flex: 1; min-height: 0; overflow-y: auto; padding: 14px 28px 8px; scrollbar-width: thin; }\n.sectary-thread-inner { display: flex; flex-direction: column; gap: 12px; width: 100%; max-width: 880px; min-height: 100%; margin: 0 auto; }\n.sectary-turn { display: flex; flex-direction: column; gap: 12px; min-width: 0; }\n.sectary-chat-user-row { display: flex; justify-content: flex-end; padding-left: 12%; }\n.sectary-chat-bubble { max-width: 76%; padding: 9px 15px; border-radius: 16px 16px 5px 16px; background: color-mix(in srgb, var(--s-text) 6%, var(--s-panel)); color: var(--s-text); font-size: 13.5px; line-height: 1.6; white-space: pre-wrap; overflow-wrap: anywhere; }\n.sectary-chat-assistant { display: flex; align-items: flex-start; gap: 10px; min-width: 0; }\n.sectary-chat-avatar { display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; flex: none; margin-top: 2px; border-radius: 8px; background: var(--s-accent-soft); color: var(--s-accent); }\n.sectary-chat-avatar.is-spacer { visibility: hidden; }\n.sectary-chat-body { display: flex; flex-direction: column; align-items: flex-start; gap: 10px; flex: 1; min-width: 0; }\n.sectary-chat-cardwrap { align-items: stretch; }\n.sectary-chat-text { color: var(--s-text); font-size: 14px; line-height: 1.7; white-space: pre-wrap; overflow-wrap: anywhere; word-break: break-word; }\n.sectary-chat-assistant.is-error .sectary-chat-text { color: var(--s-danger-text); }\n.sectary-chat-streaming { margin-top: 2px; }\n.sectary-chat-empty { display: flex; flex-direction: column; align-items: center; gap: 8px; max-width: 480px; margin: auto; padding: 48px 16px; text-align: center; }\n.sectary-chat-empty-mark { display: inline-flex; align-items: center; justify-content: center; width: 46px; height: 46px; border-radius: 13px; background: var(--s-accent-soft); color: var(--s-accent); }\n.sectary-chat-empty-title { margin: 6px 0 0; font-size: 17px; font-weight: 650; color: var(--s-text); }\n.sectary-chat-empty-hint { margin: 0; font-size: 13px; line-height: 1.65; color: var(--s-muted); overflow-wrap: anywhere; }\n.sectary-load-older { align-self: center; flex-shrink: 0; }\n.sectary-dispatch-card { width: 100%; min-width: 0; border: 1px solid var(--s-border); border-radius: 14px; background: var(--s-panel); overflow: hidden; }\n.sectary-dispatch-head { display: flex; align-items: center; gap: 8px; min-width: 0; padding: 10px 12px; }\n.sectary-dispatch-icon { display: inline-flex; align-items: center; justify-content: center; width: 24px; height: 24px; flex: none; border-radius: 7px; background: var(--s-accent-soft); color: var(--s-accent); }\n.sectary-dispatch-title { flex: 1; min-width: 0; margin: 0; color: var(--s-text); font-size: 13px; font-weight: 600; line-height: 1.4; overflow-wrap: anywhere; }\n.sectary-dispatch-badge { display: inline-flex; align-items: center; gap: 5px; flex: none; padding: 2px 8px; border: 1px solid color-mix(in srgb, var(--s-text) 9%, transparent); border-radius: 999px; background: color-mix(in srgb, var(--s-text) 5%, transparent); color: var(--s-muted); font-size: 11px; font-weight: 550; line-height: 1.45; white-space: nowrap; }\n.sectary-dispatch-badge-dot { width: 6px; height: 6px; flex: none; border-radius: 50%; background: currentColor; }\n.sectary-dispatch-badge.is-running, .sectary-dispatch-badge.is-pending_dispatch { border-color: color-mix(in srgb, var(--s-accent) 28%, transparent); background: var(--s-accent-soft); color: var(--s-accent); }\n.sectary-dispatch-badge.is-completed, .sectary-dispatch-badge.is-active { border-color: color-mix(in srgb, var(--s-success) 32%, transparent); background: color-mix(in srgb, var(--s-success) 12%, transparent); color: var(--s-success-text); }\n.sectary-dispatch-badge.is-waiting_interaction, .sectary-dispatch-badge.is-paused { border-color: color-mix(in srgb, var(--s-warn) 40%, transparent); background: color-mix(in srgb, var(--s-warn) 12%, transparent); color: var(--s-warn-text); }\n.sectary-dispatch-badge.is-failed { border-color: color-mix(in srgb, var(--s-danger) 38%, transparent); background: color-mix(in srgb, var(--s-danger) 12%, transparent); color: var(--s-danger-text); }\n.sectary-dispatch-body { display: flex; flex-direction: column; gap: 8px; padding: 0 12px 10px 44px; }\n.sectary-dispatch-progress { display: flex; align-items: flex-start; gap: 7px; color: var(--s-text); font-size: 12.5px; line-height: 1.55; white-space: pre-wrap; overflow-wrap: anywhere; }\n.sectary-dispatch-pulse { width: 6px; height: 6px; flex: none; margin-top: 5px; border-radius: 50%; background: var(--s-accent); animation: sectary-pulse 1.2s ease-in-out infinite; }\n.sectary-dispatch-result { color: var(--s-text); font-size: 13px; line-height: 1.6; white-space: pre-wrap; overflow-wrap: anywhere; }\n.sectary-dispatch-result.is-error { color: var(--s-danger-text); }\n.sectary-dispatch-hint { color: var(--s-muted); font-size: 11.5px; line-height: 1.55; overflow-wrap: anywhere; }\n.sectary-dispatch-footer { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px 10px; padding: 8px 12px; border-top: 1px solid color-mix(in srgb, var(--s-text) 7%, transparent); }\n.sectary-dispatch-meta { color: var(--s-muted); font-size: 11.5px; line-height: 1.5; overflow-wrap: anywhere; }\n.sectary-dispatch-link { display: inline-flex; align-items: center; gap: 4px; padding: 3px 4px; border: none; border-radius: 6px; background: transparent; color: var(--s-accent); font-size: 12px; font-weight: 550; line-height: 1.4; }\n.sectary-root .sectary-dispatch-link:hover { background: var(--s-accent-soft); }\n.sectary-schedule-body { display: flex; flex-direction: column; gap: 4px; padding: 0 12px 10px 44px; }\n.sectary-schedule-when { display: flex; align-items: flex-start; gap: 6px; color: var(--s-text); font-size: 12.5px; font-weight: 550; line-height: 1.55; overflow-wrap: anywhere; }\n.sectary-schedule-when svg { flex: none; margin-top: 3px; }\n.sectary-schedule-hint { color: var(--s-muted); font-size: 11.5px; line-height: 1.55; }\n.sectary-task-interaction { min-width: 0; }\n.sectary-dispatch-body .sectary-card.sectary-interaction { padding: 10px; border-radius: 10px; background: var(--s-bg); }\n.sectary-chat-interaction { display: flex; flex-direction: column; margin-left: 38px; min-width: 0; }\n.sectary-chat-interaction .sectary-card { width: 100%; }\n.sectary-chat-composer-wrap { flex: none; padding: 6px 28px 11px; background: var(--s-bg); }\n.sectary-chat-composer { display: flex; flex-direction: column; gap: 8px; width: 100%; max-width: 820px; margin: 0 auto; padding: 11px 11px 9px 15px; border: 1px solid color-mix(in srgb, var(--s-text) 13%, transparent); border-radius: 16px; background: color-mix(in srgb, var(--s-text) 3%, var(--s-panel)); transition: border-color 0.12s ease; }\n.sectary-chat-composer:focus-within { border-color: color-mix(in srgb, var(--s-accent) 55%, var(--s-border)); }\n.sectary-chat-input { width: 100%; min-height: 24px; max-height: 160px; padding: 0; border: none; background: transparent; color: var(--s-text); outline: none; resize: none; field-sizing: content; overflow-y: auto; font-size: 14px; line-height: 1.55; }\n.sectary-chat-input:focus-visible { outline: none; }\n.sectary-chat-input::placeholder { color: var(--s-muted); opacity: 1; }\n.sectary-chat-input:disabled { opacity: 0.65; cursor: not-allowed; }\n.sectary-chat-composer-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; }\n.sectary-chat-chip { display: inline-flex; align-items: center; gap: 6px; padding: 3px 7px; border-radius: 7px; background: var(--s-accent-soft); color: color-mix(in srgb, var(--s-accent) 78%, var(--s-text)); font-size: 11px; font-weight: 550; line-height: 1.4; white-space: nowrap; }\n.sectary-chat-composer-actions { display: flex; align-items: center; gap: 6px; margin-left: auto; }\n.sectary-chat-send, .sectary-chat-stop { display: inline-flex; align-items: center; justify-content: center; width: 30px; height: 30px; flex: none; padding: 0; border-radius: 9px; }\n.sectary-chat-send { border: none; background: var(--s-accent); color: var(--s-on-accent); }\n.sectary-chat-send:hover:not(:disabled) { background: color-mix(in srgb, var(--s-accent) 88%, var(--s-text)); }\n.sectary-chat-send:disabled { border: 1px solid var(--s-border); background: var(--s-panel); color: var(--s-muted); opacity: 1; cursor: not-allowed; }\n.sectary-chat-stop { border: 1px solid color-mix(in srgb, var(--s-danger) 35%, var(--s-border)); background: transparent; color: var(--s-danger-text); }\n.sectary-chat-stop:hover:not(:disabled) { border-color: var(--s-danger); background: color-mix(in srgb, var(--s-danger) 10%, transparent); }\n.sectary-chat-stop:disabled { opacity: 0.5; cursor: not-allowed; }\n.sectary-chat-stopbusy { font-size: 13px; line-height: 1; }\n.sectary-chat-composer-hint { max-width: 820px; margin: 7px auto 0; color: var(--s-muted); font-size: 10.5px; line-height: 1.4; text-align: center; overflow-wrap: anywhere; }\n.sectary-composer-error { max-width: 820px; margin: 0 auto 7px; text-align: center; }\n.sectary-root.sectary-settings { height: auto; min-height: 0; padding: 0; overflow: visible; background: transparent; }\n.sectary-settings-header { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 12px 16px; padding-bottom: 2px; }\n.sectary-settings-body { display: flex; flex-direction: column; gap: 14px; min-width: 0; }\n.sectary-settings .sectary-panel { flex: none; overflow: visible; padding: 0; gap: 12px; }\n.sectary-settings > .sectary-banner { margin: 0; }\n.sectary-settings .sectary-toast { position: fixed; right: 28px; bottom: 28px; z-index: 1000; }\n@media (max-width: 720px) {\n  .sectary-chat-header { padding: 10px 14px; min-height: 54px; }\n  .sectary-chat-role { max-width: 48vw; }\n  .sectary-chat-header-meta { gap: 8px; }\n  .sectary-native-link span { display: none; }\n  .sectary-chat > .sectary-banner, .sectary-settings > .sectary-banner { margin: 10px 14px 0; }\n  .sectary-thread { padding: 12px 14px 8px; }\n  .sectary-chat-user-row { padding-left: 0; }\n  .sectary-chat-bubble { max-width: 88%; }\n  .sectary-chat-composer-wrap { padding: 6px 14px 10px; }\n  .sectary-chat-interaction { margin-left: 0; }\n  .sectary-dispatch-head { align-items: flex-start; flex-wrap: wrap; }\n  .sectary-dispatch-badge { margin-left: 32px; }\n  .sectary-dispatch-body, .sectary-schedule-body { padding-left: 12px; }\n}\n@media (max-width: 480px) {\n  .sectary-chat-avatar { display: none; }\n  .sectary-chat-interaction { margin-left: 0; }\n  .sectary-chat-composer-actions { gap: 4px; }\n  .sectary-chat-chip { white-space: normal; }\n}\n.sectary-md { color: inherit; line-height: 1.68; white-space: normal; overflow-wrap: anywhere; word-break: break-word; min-width: 0; max-width: 100%; }\n.sectary-md > :first-child { margin-top: 0; }\n.sectary-md > :last-child { margin-bottom: 0; }\n.sectary-md h1, .sectary-md h2, .sectary-md h3, .sectary-md h4, .sectary-md h5, .sectary-md h6 { margin: 0.95em 0 0.4em; color: inherit; font-weight: 650; line-height: 1.35; overflow-wrap: anywhere; }\n.sectary-md h1 { margin-top: 1.1em; font-size: 1.45em; letter-spacing: -0.01em; }\n.sectary-md h2 { margin-top: 1.05em; font-size: 1.3em; letter-spacing: -0.005em; }\n.sectary-md h3 { font-size: 1.15em; }\n.sectary-md h4 { font-size: 1.05em; font-weight: 600; }\n.sectary-md h5 { font-size: 1em; font-weight: 600; }\n.sectary-md h6 { font-size: 0.95em; font-weight: 600; }\n.sectary-md p { margin: 0.55em 0; color: inherit; }\n.sectary-md strong { color: inherit; font-weight: 650; }\n.sectary-md em { color: inherit; font-style: italic; }\n.sectary-md del { color: inherit; text-decoration: line-through; }\n.sectary-md code { padding: 1px 5px; border: 1px solid color-mix(in srgb, var(--s-text) 9%, transparent); border-radius: 5px; background: color-mix(in srgb, var(--s-text) 6%, transparent); color: inherit; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 0.9em; overflow-wrap: anywhere; word-break: break-word; }\n.sectary-md pre { margin: 0.7em 0; padding: 11px 13px; max-width: 100%; overflow-x: auto; border: 1px solid color-mix(in srgb, var(--s-text) 9%, transparent); border-radius: 10px; background: color-mix(in srgb, var(--s-text) 6%, var(--s-panel)); color: inherit; font-size: 12.5px; line-height: 1.6; }\n.sectary-md pre code { display: block; padding: 0; border: none; border-radius: 0; background: transparent; color: inherit; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: inherit; line-height: inherit; white-space: pre; word-break: normal; overflow-wrap: normal; }\n.sectary-md-codeblock { margin: 0.7em 0; min-width: 0; max-width: 100%; }\n.sectary-md-codeblock pre { margin: 0; }\n.sectary-md-lang { display: block; margin: 0 0 4px 2px; color: var(--s-muted); font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 11px; line-height: 1.4; overflow-wrap: anywhere; }\n.sectary-md blockquote { margin: 0.7em 0; padding: 4px 12px; border-left: 3px solid color-mix(in srgb, var(--s-accent) 55%, var(--s-border)); border-radius: 0 8px 8px 0; background: color-mix(in srgb, var(--s-text) 3%, transparent); color: inherit; }\n.sectary-md blockquote > :first-child { margin-top: 0; }\n.sectary-md blockquote > :last-child { margin-bottom: 0; }\n.sectary-md ul, .sectary-md ol { margin: 0.5em 0; padding-left: 1.5em; color: inherit; }\n.sectary-md ul { list-style: disc; }\n.sectary-md ol { list-style: decimal; }\n.sectary-md li { margin: 0.22em 0; padding-left: 0.1em; overflow-wrap: anywhere; }\n.sectary-md li > p { margin: 0.25em 0; }\n.sectary-md li > ul, .sectary-md li > ol { margin: 0.25em 0; }\n.sectary-md-table-wrap { margin: 0.7em 0; max-width: 100%; overflow-x: auto; border: 1px solid var(--s-border); border-radius: 10px; }\n.sectary-md table { width: 100%; border-collapse: collapse; color: inherit; font-size: 0.94em; line-height: 1.55; }\n.sectary-md th, .sectary-md td { padding: 7px 10px; border-bottom: 1px solid var(--s-border); color: inherit; text-align: left; vertical-align: top; overflow-wrap: anywhere; }\n.sectary-md th { background: color-mix(in srgb, var(--s-text) 4%, var(--s-panel)); font-weight: 650; }\n.sectary-md tr:last-child td { border-bottom: none; }\n.sectary-md th + th, .sectary-md td + td { border-left: 1px solid color-mix(in srgb, var(--s-text) 6%, transparent); }\n.sectary-md a { color: color-mix(in srgb, var(--s-accent) 78%, var(--s-text)); text-decoration: underline; text-underline-offset: 2px; overflow-wrap: anywhere; }\n.sectary-md a:hover { color: var(--s-text); }\n.sectary-md hr { height: 0; margin: 1.1em 0; border: none; border-top: 1px solid var(--s-border); background: transparent; }\n.sectary-md-caret { display: inline-block; width: 0.48em; height: 1.05em; margin-left: 2px; vertical-align: text-bottom; border-radius: 2px; background: var(--s-accent); animation: sectary-pulse 1.1s ease-in-out infinite; }\n.sectary-md pre code .sectary-md-caret { vertical-align: middle; }\n.sectary-dispatch-metas { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; flex: 1 1 auto; min-width: 0; }\n.sectary-dispatch-chips { display: flex; flex-wrap: wrap; align-items: center; gap: 5px; min-width: 0; max-width: 100%; }\n.sectary-dispatch-chip { display: inline-flex; align-items: center; gap: 4px; max-width: 100%; padding: 2px 8px; border: 1px solid color-mix(in srgb, var(--s-text) 10%, transparent); border-radius: 999px; background: color-mix(in srgb, var(--s-text) 5%, var(--s-panel)); color: var(--s-text); font-size: 11px; font-weight: 500; line-height: 1.45; white-space: normal; overflow-wrap: anywhere; word-break: break-word; text-align: left; }\n.sectary-dispatch-chip svg { flex: none; }\n.sectary-dispatch-chip.is-model { border-color: color-mix(in srgb, var(--s-accent) 24%, var(--s-border)); background: var(--s-accent-soft); }\n.sectary-dispatch-chip.is-team { border-color: color-mix(in srgb, var(--s-success) 32%, var(--s-border)); background: color-mix(in srgb, var(--s-success) 10%, var(--s-panel)); }\n.sectary-dispatch-chip.is-permission { border-color: color-mix(in srgb, var(--s-warn) 36%, var(--s-border)); background: color-mix(in srgb, var(--s-warn) 10%, var(--s-panel)); }\n@media (max-width: 720px) {\n  .sectary-dispatch-metas { flex-basis: 100%; }\n  .sectary-md h1 { font-size: 1.35em; }\n  .sectary-md h2 { font-size: 1.22em; }\n  .sectary-md pre { padding: 10px 11px; font-size: 12px; }\n}\n" },
    },
  }),
})
