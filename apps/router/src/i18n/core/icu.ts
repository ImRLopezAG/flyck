import { TYPE, parse, type MessageFormatElement } from "@formatjs/icu-messageformat-parser";
import type { SourceCatalog, TargetCatalog } from "./types";

export type ArgumentRole = "plain" | "number" | "date" | "time" | "select" | "plural" | "selectordinal" | "tag";

export interface IcuIssue {
  readonly id: string;
  readonly code: "invalid-source" | "invalid-target" | "missing-argument" | "extra-argument" | "argument-role";
  readonly message: string;
}

/** Parses with FormatJS, requiring `other` in every plural/select. */
export function parseMessage(message: string): MessageFormatElement[] {
  return parse(message, { requiresOtherClause: true });
}

/** Maps each argument name to the sorted roles it is used with. */
export function argumentRoles(elements: readonly MessageFormatElement[]): Map<string, ArgumentRole[]> {
  const roles = new Map<string, Set<ArgumentRole>>();

  const add = (name: string, role: ArgumentRole) => roles.set(name, (roles.get(name) ?? new Set()).add(role));

  const visit = (nodes: readonly MessageFormatElement[]) => {
    for (const node of nodes) {
      switch (node.type) {
        case TYPE.argument:
          add(node.value, "plain");
          break;
        case TYPE.number:
          add(node.value, "number");
          break;
        case TYPE.date:
          add(node.value, "date");
          break;
        case TYPE.time:
          add(node.value, "time");
          break;
        case TYPE.tag:
          add(node.value, "tag");
          visit(node.children);
          break;
        case TYPE.select:
        case TYPE.plural:
          add(
            node.value,
            node.type === TYPE.select ? "select" : node.pluralType === "ordinal" ? "selectordinal" : "plural",
          );

          for (const option of Object.values(node.options)) visit(option.value);
          break;
      }
    }
  };

  visit(elements);

  return new Map([...roles].sort(([a], [b]) => (a < b ? -1 : 1)).map(([name, set]) => [name, [...set].sort()]));
}

/**
 * Checks a translation against its source: both must parse and use the same
 * argument names with the same roles. Option keys (plural categories, select
 * cases) are not compared because they legitimately vary by locale.
 */
export function compareMessages(id: string, source: string, target: string): IcuIssue[] {
  let sourceRoles: Map<string, ArgumentRole[]>;
  let targetRoles: Map<string, ArgumentRole[]>;

  try {
    sourceRoles = argumentRoles(parseMessage(source));
  } catch (error) {
    return [issue(id, "invalid-source", `cannot parse English message: ${reason(error)}`)];
  }

  try {
    targetRoles = argumentRoles(parseMessage(target));
  } catch (error) {
    return [issue(id, "invalid-target", `cannot parse translation: ${reason(error)}`)];
  }

  const issues: IcuIssue[] = [];

  for (const [name, roles] of sourceRoles) {
    const other = targetRoles.get(name);

    if (!other) issues.push(issue(id, "missing-argument", `translation omits {${name}}`));
    else if (roles.join() !== other.join())
      issues.push(
        issue(id, "argument-role", `{${name}} is ${roles.join("/")} in English but ${other.join("/")} in translation`),
      );
  }

  for (const name of targetRoles.keys())
    if (!sourceRoles.has(name)) issues.push(issue(id, "extra-argument", `translation adds unknown {${name}}`));

  return issues;
}

/** Validates every active English message and any translation it has. */
export function validateCatalogs(source: SourceCatalog, target: TargetCatalog): IcuIssue[] {
  return Object.keys(source.messages)
    .sort()
    .flatMap((id) => {
      const record = source.messages[id];

      if (!record || record.state === "obsolete") return [];
      const translation = target.messages[id]?.message;

      if (translation) return compareMessages(id, record.message, translation);

      return checkSource(id, record.message);
    });
}

/** Parses an English message alone, for entries not yet translated. */
function checkSource(id: string, message: string): IcuIssue[] {
  try {
    parseMessage(message);

    return [];
  } catch (error) {
    return [issue(id, "invalid-source", `cannot parse English message: ${reason(error)}`)];
  }
}

// oxlint-disable-next-line anti-slop/no-unknown-parameters -- FormatJS throws untyped parse errors.
const reason = (error: unknown) => (error instanceof Error ? error.message : String(error));

const issue = (id: string, code: IcuIssue["code"], text: string): IcuIssue => ({
  id,
  code,
  message: `${id}: ${text}`,
});
