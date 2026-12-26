import { Features, transform } from "lightningcss";
import { resolveStyle } from "./resolve";
import type { Condition, Declaration, Layer, StyleTable, StyleWarning } from "./types";
import { parseLength, splitTopLevel } from "./values";

/**
 * Old Safari targets make lightningcss lower modern colours (oklch, lab, color-mix, display-p3) to
 * sRGB fallbacks, which Nitro UI's `0xRRGGBBAA` colours can hold. Logical properties stay as they
 * are: lowered, they become `:lang()` selectors Nitro UI cannot match, and the mapper reads them.
 */
const TARGETS = { safari: 9 << 16 };
const EXCLUDE = Features.LogicalProperties;

interface Chunk {
  css: string;
  filename: string;
  order: number | undefined;
  tag: string | undefined;
  /** lightningcss output, computed once per chunk. */
  normalized?: string;
}

export interface StyleSheetOptions {
  /** The platform being built; rules for the other platform are dropped. */
  platform: string | undefined;
}

export interface AddOptions {
  filename?: string;
  /** A fixed cascade position for every rule in the CSS, such as a StyleX priority. */
  order?: number;
  /** Marks warnings from this CSS with the front end that added it. */
  tag?: string;
}

interface ParsedDeclarations {
  decls: Declaration[];
  important: Declaration[];
}

type Node =
  | { type: "rule"; prelude: string; body: string }
  | { type: "at"; name: string; prelude: string; body: string | undefined };

/** Splits CSS text into top-level rules and at-rules, skipping comments. */
function nodes(css: string): Node[] {
  const result: Node[] = [];
  let index = 0;
  while (index < css.length) {
    let prelude = "";
    let quote: string | null = null;
    for (; index < css.length; index++) {
      const char = css[index]!;
      if (quote !== null) {
        prelude += char;
        if (char === quote) quote = null;
      } else if (char === "/" && css[index + 1] === "*") {
        index = css.indexOf("*/", index + 2);
        if (index === -1) index = css.length;
        else index++;
      } else if (char === '"' || char === "'") {
        quote = char;
        prelude += char;
      } else if (char === "{" || char === ";" || char === "}") break;
      else prelude += char;
    }
    const terminator = css[index];
    prelude = prelude.trim();
    if (terminator === "{") {
      let depth = 1;
      const start = ++index;
      for (; index < css.length && depth > 0; index++) {
        const char = css[index];
        if (char === '"' || char === "'") index = css.indexOf(char, index + 1);
        else if (char === "{") depth++;
        else if (char === "}") depth--;
      }
      const body = css.slice(start, index - 1);
      if (prelude.startsWith("@")) {
        const [, name = "", rest = ""] = /^@([\w-]+)\s*([\s\S]*)$/.exec(prelude) ?? [];
        result.push({ type: "at", name, prelude: rest.trim(), body });
      } else result.push({ type: "rule", prelude, body });
    } else {
      index++;
      if (prelude.startsWith("@")) {
        const [, name = "", rest = ""] = /^@([\w-]+)\s*([\s\S]*)$/.exec(prelude) ?? [];
        result.push({ type: "at", name, prelude: rest.trim(), body: undefined });
      }
    }
  }
  return result;
}

/** Cascade offset for `!important` declarations, above every normal declaration's order. */
const IMPORTANT = 1e12;

/** The declarations of a rule body; `important` collects the `!important` ones instead, when given. */
function declarations(body: string, important?: Declaration[]): Declaration[] {
  const result: Declaration[] = [];
  for (const part of splitTopLevel(body.replace(/\/\*[\s\S]*?\*\//g, ""), ";")) {
    const colon = part.indexOf(":");
    if (colon === -1) continue;
    const property = part.slice(0, colon).trim();
    const raw = part.slice(colon + 1);
    const value = raw.replace(/!\s*important\s*$/i, "").trim();
    if (property === "") continue;
    const declaration: Declaration = [property.startsWith("--") ? property : property.toLowerCase(), value];
    (important !== undefined && value !== raw.trim() ? important : result).push(declaration);
  }
  return result;
}

type Media = { when: Condition[] } | { drop: true } | { unsupported: string };

function mediaFeature(feature: string, platform: string | undefined): Condition | "drop" | "always" | null {
  const match = /^\(\s*([\w-]+)\s*:\s*(.+?)\s*\)$/.exec(feature.trim());
  if (match === null) return null;
  const [, name = "", value = ""] = match;
  const px = () => {
    const length = parseLength(value);
    return typeof length === "number" ? length : null;
  };
  switch (name) {
    case "nitro-platform":
      return value === platform ? "always" : "drop";
    case "prefers-color-scheme":
      return value === "dark" || value === "light" ? { kind: "scheme", value } : null;
    case "prefers-reduced-motion":
      return value === "reduce" || value === "no-preference" ? { kind: "motion", value } : null;
    case "orientation":
      return value === "landscape" || value === "portrait" ? { kind: "orientation", value } : null;
    case "min-width":
    case "max-width":
    case "min-height":
    case "max-height": {
      const size = px();
      if (size === null) return null;
      const [bound, axis] = name.split("-") as ["min" | "max", "width" | "height"];
      return { kind: axis, [bound]: size };
    }
    default:
      return null;
  }
}

function parseMedia(query: string, platform: string | undefined): Media {
  if (splitTopLevel(query, ",").length > 1) return { unsupported: `@media ${query}` };
  let text = query.trim();
  let negate = false;
  if (text.startsWith("not all and ")) {
    negate = true;
    text = text.slice("not all and ".length);
  } else if (/^(only )?screen and /.test(text)) text = text.replace(/^(only )?screen and /, "");
  else if (text === "all" || text === "screen") return { when: [] };
  const when: Condition[] = [];
  for (const feature of text.split(/\s+and\s+/)) {
    const condition = mediaFeature(feature, platform);
    if (condition === "drop") return { drop: true };
    if (condition === "always") continue;
    if (condition === null) {
      // Nitro UI apps run on touch screens, where `(hover: hover)` never matches.
      if (/^\(\s*(any-)?hover\s*:\s*hover\s*\)$/.test(feature.trim())) return { unsupported: ":hover" };
      return { unsupported: `@media ${query}` };
    }
    when.push(condition);
  }
  if (!negate) return { when };
  // `not all and (min-width: X)`, Tailwind's `max-*`, is the open range below X.
  const [only] = when;
  if (when.length === 1 && (only!.kind === "width" || only!.kind === "height") && only!.min !== undefined) {
    return { when: [{ kind: only!.kind, max: only!.min - 0.01 }] };
  }
  return { unsupported: `@media ${query}` };
}

type Target =
  | { root: true }
  | { className: string; when: Condition[] }
  | { unsupported: string; className?: string; message?: string }
  | null;

function unescapeClass(text: string) {
  return text.replace(/\\([0-9a-f]{1,6}\s?|.)/gi, (_, escaped: string) =>
    /^[0-9a-f]{1,6}\s?$/i.test(escaped) && escaped.length > 1
      ? String.fromCodePoint(parseInt(escaped.trim(), 16))
      : escaped.trim() === ""
        ? escaped
        : escaped[0]!,
  );
}

const CLASS = String.raw`\.((?:\\[0-9a-fA-F]{1,6}\s?|\\.|[\w-])+)`;
const GROUP = String.raw`:where\(\.(group(?:\\/[\w-]+)?)\):(active|focus)`;
const GROUP_OUTER = new RegExp(String.raw`^:is\(${GROUP}\s+${CLASS}\)$`);
const GROUP_INNER = new RegExp(String.raw`^${CLASS}:is\(${GROUP}\s+\*\)$`);
const CHILDREN = new RegExp(String.raw`^:where\(${CLASS}\s*>\s*:not\(\s*:last-child\s*\)\)$`);
const LEADING_CLASS = new RegExp(String.raw`^${CLASS}`);

function pseudoCondition(pseudo: string): Condition | string {
  if (pseudo === ":active") return { kind: "state", value: "active" };
  if (pseudo === ":focus" || pseudo === ":focus-visible" || pseudo === ":focus-within") {
    return { kind: "state", value: "focus" };
  }
  return pseudo;
}

function groupCondition(group: string, state: string): Condition {
  const name = unescapeClass(group).split("/")[1];
  const condition: Condition = { kind: "group", value: state as "active" };
  if (name !== undefined) condition.name = name;
  return condition;
}

/** Reads which class a selector styles, and under which states. */
function parseSelector(selector: string): Target {
  const text = selector.trim();
  if (text === ":root" || text === ":host" || text === "html") return { root: true };
  const groupOuter = GROUP_OUTER.exec(text);
  if (groupOuter !== null) {
    return { className: unescapeClass(groupOuter[3]!), when: [groupCondition(groupOuter[1]!, groupOuter[2]!)] };
  }
  const groupInner = GROUP_INNER.exec(text);
  if (groupInner !== null) {
    return { className: unescapeClass(groupInner[1]!), when: [groupCondition(groupInner[2]!, groupInner[3]!)] };
  }
  // Tailwind's space-* and divide-* style the children of the class, which Nitro UI cannot select.
  const children = CHILDREN.exec(text);
  if (children !== null) {
    const className = unescapeClass(children[1]!);
    const hint = className.startsWith("divide-") ? "draw dividers between the children" : "use gap-* on the parent";
    return {
      unsupported: "> :not(:last-child)",
      className,
      message: `\`${className}\` styles its children, which Nitro UI cannot select; ${hint} instead`,
    };
  }
  const match = LEADING_CLASS.exec(text);
  if (match === null) return null;
  const className = unescapeClass(match[1]!);
  let rest = text.slice(match[0].length);
  // StyleX repeats a class to raise specificity, and themes match `.theme:root` too.
  while (rest.startsWith(match[0])) rest = rest.slice(match[0].length);
  rest = rest.replace(/^:root/, "");
  const when: Condition[] = [];
  for (const pseudo of rest.match(/::?[\w-]+(\([^)]*\))?|[^:]+/g) ?? []) {
    if (
      /^::?(before|after|placeholder|selection|marker|first-line|first-letter|backdrop|file-selector-button)/.test(
        pseudo,
      )
    ) {
      return { unsupported: pseudo.replace(/^:(?!:)/, "::"), className };
    }
    const condition = pseudoCondition(pseudo);
    if (typeof condition === "string") return { unsupported: condition.trim(), className };
    when.push(condition);
  }
  return { className, when };
}

/** Accumulates CSS from Tailwind or StyleX into a {@linkcode StyleTable}, with warnings per class. */
export class StyleSheet {
  private readonly chunks = new Map<string, Chunk>();
  private built: { table: StyleTable; warnings: Map<string, StyleWarning[]> } | undefined;
  private readonly runtime = new Set<string>();
  /**
   * Parses kept from the last build. A front end adds CSS between transforms (StyleX once per file),
   * and each addition rebuilds the table, so unchanged rule bodies and declarations are not parsed or
   * resolved again. Entries a build does not use are dropped with it.
   */
  private parsed: { nodes: Map<string, Node[]>; declarations: Map<string, ParsedDeclarations> } = {
    nodes: new Map(),
    declarations: new Map(),
  };
  /** Each declaration list's resolve warnings, valid while the root variables they read stay the same. */
  private resolveWarnings: { root: string; byDecls: WeakMap<readonly Declaration[], StyleWarning[]> } = {
    root: "",
    byDecls: new WeakMap(),
  };

  constructor(private readonly options: StyleSheetOptions) {}

  /** Marks root variables an app sets at runtime, so classes reading them are not compiled to constants. */
  addRuntimeVariables(names: Iterable<string>) {
    const size = this.runtime.size;
    for (const name of names) this.runtime.add(name);
    if (this.runtime.size !== size) this.built = undefined;
  }

  /** Adds or replaces the CSS stored under `id`. */
  set(id: string, css: string, options: AddOptions = {}) {
    const existing = this.chunks.get(id);
    if (existing?.css === css && existing.order === options.order) return;
    this.chunks.set(id, { css, filename: options.filename ?? id, order: options.order, tag: options.tag });
    this.built = undefined;
  }

  delete(id: string) {
    this.built = undefined;
    return this.chunks.delete(id);
  }

  get table(): StyleTable {
    return this.build().table;
  }

  /** What Nitro UI cannot render in a class: unsupported selectors and declarations. */
  warningsFor(className: string): StyleWarning[] {
    return this.build().warnings.get(className) ?? [];
  }

  private build() {
    if (this.built !== undefined) return this.built;
    const previous = this.parsed;
    const parsed = (this.parsed = {
      nodes: new Map<string, Node[]>(),
      declarations: new Map<string, ParsedDeclarations>(),
    });
    const nodesOf = (css: string) => {
      let list = parsed.nodes.get(css) ?? previous.nodes.get(css);
      if (list === undefined) list = nodes(css);
      parsed.nodes.set(css, list);
      return list;
    };
    const declarationsOf = (body: string) => {
      let result = parsed.declarations.get(body) ?? previous.declarations.get(body);
      if (result === undefined) {
        const important: Declaration[] = [];
        result = { decls: declarations(body, important), important };
      }
      parsed.declarations.set(body, result);
      return result;
    };
    const table: StyleTable = { classes: Object.create(null), root: [], initial: Object.create(null), noInherit: [] };
    const warnings = new Map<string, StyleWarning[]>();
    const tags = new Map<string, string>();
    const warn = (className: string, warning: StyleWarning) => {
      const list = warnings.get(className) ?? [];
      const tag = tags.get(className) ?? currentTag();
      if (!list.some((existing) => existing.message === warning.message)) {
        list.push({ ...warning, className, ...(tag !== undefined && { tag }) });
      }
      warnings.set(className, list);
    };
    let index = 0;
    let tag: string | undefined;
    const currentTag = () => tag;
    const visit = (list: Node[], when: Condition[], order: number | undefined) => {
      for (const node of list) {
        if (node.type === "at") {
          if (node.body === undefined) continue;
          if (node.name === "layer") visit(nodesOf(node.body), when, order);
          else if (node.name === "media") {
            const media = parseMedia(node.prelude, this.options.platform);
            if ("when" in media) visit(nodesOf(node.body), [...when, ...media.when], order);
            else if ("unsupported" in media) {
              for (const rule of flatten(nodes(node.body))) {
                for (const selector of splitTopLevel(rule.prelude, ",")) {
                  const target = parseSelector(selector);
                  if (target !== null && "className" in target && target.className !== undefined) {
                    warn(target.className, unsupportedWarning(media.unsupported, selector));
                  }
                }
              }
            }
          } else if (node.name === "property") {
            const decls = new Map(declarations(node.body));
            const initial = decls.get("initial-value");
            if (initial !== undefined) table.initial[node.prelude] = initial;
            if (decls.get("inherits") === "false") table.noInherit.push(node.prelude);
          }
          // @supports blocks repeat their declarations for newer engines; the fallbacks outside them suffice.
          continue;
        }
        const { decls, important } = declarationsOf(node.body);
        index++;
        for (const selector of splitTopLevel(node.prelude, ",")) {
          const target = parseSelector(selector);
          if (target === null) continue;
          if ("root" in target) {
            const custom = [...decls, ...important].filter(([name]) => name.startsWith("--"));
            if (custom.length > 0) table.root.push({ when, decls: custom, order: order ?? index });
          } else if ("unsupported" in target) {
            if (target.className !== undefined) {
              const warning = unsupportedWarning(target.unsupported, selector);
              warn(target.className, target.message === undefined ? warning : { ...warning, message: target.message });
            }
          } else {
            const layer: Layer = {
              when: [...when, ...target.when],
              decls,
              order: order ?? specificity(selector) * 1e6 + index,
            };
            const layers = (table.classes[target.className] ??= []);
            if (decls.length > 0 || important.length === 0) layers.push(layer);
            // `!important` declarations win over normal ones whatever their specificity or order.
            if (important.length > 0) layers.push({ ...layer, decls: important, order: layer.order + IMPORTANT });
            if (tag !== undefined) tags.set(target.className, tag);
          }
        }
      }
    };
    for (const chunk of this.chunks.values()) {
      chunk.normalized ??= transform({
        filename: chunk.filename,
        code: Buffer.from(chunk.css),
        targets: TARGETS,
        exclude: EXCLUDE,
        errorRecovery: true,
      }).code.toString();
      tag = chunk.tag;
      visit(nodesOf(chunk.normalized), [], chunk.order);
    }
    tag = undefined;
    // A single layer's warnings depend only on its declarations and the root variables they read.
    const root = JSON.stringify([table.initial, table.root]);
    if (this.resolveWarnings.root !== root) this.resolveWarnings = { root, byDecls: new WeakMap() };
    const { byDecls } = this.resolveWarnings;
    for (const [className, layers] of Object.entries(table.classes)) {
      for (const layer of layers) {
        let found = byDecls.get(layer.decls);
        if (found === undefined) {
          found = resolveStyle({ layers: [{ ...layer, when: [] }], table, active: () => true }).warnings;
          byDecls.set(layer.decls, found);
        }
        for (const warning of found) warn(className, warning);
      }
    }
    if (this.runtime.size > 0) table.runtime = [...this.runtime];
    this.built = { table, warnings };
    return this.built;
  }
}

function flatten(list: Node[]): { prelude: string }[] {
  return list.flatMap((node) =>
    node.type === "rule" ? [node] : node.body === undefined ? [] : flatten(nodes(node.body)),
  );
}

function unsupportedWarning(feature: string, selector: string): StyleWarning {
  const what = feature.startsWith("@") ? feature : `\`${feature}\``;
  return { declaration: selector.trim(), message: `${what} is not supported by Nitro UI` };
}

/** Classes and pseudo-classes count; `:where()` contributes nothing. */
function specificity(selector: string) {
  const text = selector.replace(/:where\([^)]*\)/g, "").replace(/\\./g, "x");
  return (text.match(/\.[\w-]/g) ?? []).length + (text.match(/(?<!:):(?!is\(|where\(|not\()[\w-]+/g) ?? []).length;
}
