import MagicString from "magic-string";
import { parseAst } from "rolldown/parseAst";
import type { CompiledClassName } from "./compile";
import type { StyleWarning } from "./types";

// A loose ESTree node: the transform reads only a few fields of a few node types.
interface AstNode {
  type: string;
  start: number;
  end: number;
  [key: string]: unknown;
}

const isNode = (value: unknown): value is AstNode =>
  typeof value === "object" && value !== null && typeof (value as AstNode).type === "string";

function walk(node: AstNode, visit: (node: AstNode) => void) {
  visit(node);
  for (const key in node) {
    const value = node[key];
    if (Array.isArray(value)) {
      for (const child of value) if (isNode(child)) walk(child, visit);
    } else if (isNode(value)) walk(value, visit);
  }
}

export interface ClassNameTransformOptions {
  /** Compiles a class list written as a literal. */
  compile: (className: string) => CompiledClassName;
  /** The module the generated code imports the runtime from. */
  runtime: string;
  /** Modules imported for their side effects, such as the class table. */
  sideEffects?: string[];
  /** Modules whose namespace import provides StyleX's `props()`. */
  stylexSources?: string[];
  /** Components that take Text props, besides names containing "Text". */
  textComponents?: string[];
  /**
   * Renders every styled element through the runtime, with its class list, so development tools can
   * inspect constant styles too. For development builds only.
   */
  inspect?: boolean;
}

export interface ClassNameTransformResult {
  code: string;
  map: ReturnType<MagicString["generateMap"]>;
  warnings: StyleWarning[];
}

function jsxName(node: AstNode): string {
  if (node.type === "JSXIdentifier") return node.name as string;
  if (node.type === "JSXMemberExpression")
    return `${jsxName(node.object as AstNode)}.${jsxName(node.property as AstNode)}`;
  return "";
}

function literalText(value: AstNode | null | undefined): string | undefined {
  if (value == null) return undefined;
  if (value.type === "Literal" && typeof value.value === "string") return value.value;
  if (value.type === "JSXExpressionContainer") return literalText(value.expression as AstNode);
  if (value.type === "TemplateLiteral" && (value.expressions as unknown[]).length === 0) {
    return ((value.quasis as AstNode[])[0]!.value as { cooked: string }).cooked;
  }
  return undefined;
}

/** A class choice made at runtime between class lists known at build time. */
interface Branches {
  /** The attribute the choice replaces. */
  attribute: AstNode;
  literals: string[];
  /** The expression choosing between one expression per literal. */
  select: (expressions: string[]) => string;
}

const propertyName = (key: AstNode) => (key.type === "Identifier" ? (key.name as string) : (key as AstNode).value);

/**
 * `className={cond ? "a" : "b"}`, or what StyleX compiles `props(a, cond && b)` with static styles to:
 * `{...{0: {className: "a"}, 1: {className: "a b"}}[!!cond << 0]}`.
 */
function branchesOf(
  code: string,
  classAttribute: AstNode | undefined,
  spreads: AstNode[],
): Branches | undefined {
  if (classAttribute !== undefined && spreads.length === 0) {
    const value = classAttribute.value as AstNode | null;
    if (value?.type !== "JSXExpressionContainer") return undefined;
    const expression = value.expression as AstNode;
    if (expression.type !== "ConditionalExpression") return undefined;
    const consequent = literalText(expression.consequent as AstNode);
    const alternate = literalText(expression.alternate as AstNode);
    if (consequent === undefined || alternate === undefined) return undefined;
    const test = expression.test as AstNode;
    return {
      attribute: classAttribute,
      literals: [consequent, alternate],
      select: ([a, b]) => `(${code.slice(test.start, test.end)}) ? ${a} : ${b}`,
    };
  }
  if (classAttribute !== undefined || spreads.length !== 1) return undefined;
  const argument = spreads[0]!.argument as AstNode;
  if (argument.type !== "MemberExpression" || argument.computed !== true) return undefined;
  const keys: string[] = [];
  const literals: string[] = [];
  for (const property of ((argument.object as AstNode).properties ?? []) as AstNode[]) {
    const inner = ((property.value as AstNode).properties ?? []) as AstNode[];
    const only = inner[0];
    if (
      property.computed === true ||
      inner.length !== 1 ||
      only!.type !== "Property" ||
      only!.computed === true ||
      propertyName(only!.key as AstNode) !== "className"
    ) {
      return undefined;
    }
    const literal = literalText(only!.value as AstNode);
    if (literal === undefined) return undefined;
    const key = property.key as AstNode;
    keys.push(code.slice(key.start, key.end));
    literals.push(literal);
  }
  if (literals.length === 0) return undefined;
  const index = argument.property as AstNode;
  return {
    attribute: spreads[0]!,
    literals,
    select: (expressions) =>
      `{${keys.map((key, i) => `${key}: ${expressions[i]}`).join(", ")}}[${code.slice(index.start, index.end)}]`,
  };
}

/**
 * Rewrites `className` on JSX elements into Nitro UI props. A literal whose styles cannot change becomes a
 * hoisted constant spread onto the element. Anything else renders through the runtime's `Styled`, which
 * subscribes only to the conditions the element uses.
 */
export function transformClassNames(
  code: string,
  filename: string,
  options: ClassNameTransformOptions,
): ClassNameTransformResult | null {
  const stylexSources = options.stylexSources ?? [];
  if (!code.includes("className") && !stylexSources.some((source) => code.includes(source))) return null;
  const lang = /\.[cm]?tsx?$/.test(filename) ? "tsx" : "jsx";
  const program = parseAst(code, { lang }, filename) as unknown as AstNode;
  const s = new MagicString(code);
  const hoisted: string[] = [];
  const warnings: StyleWarning[] = [];
  const stylexNamespaces = new Set<string>();
  const stylexProps = new Set<string>();
  let lastImportEnd = 0;
  let usesStyled = false;

  for (const statement of program.body as AstNode[]) {
    if (statement.type !== "ImportDeclaration") continue;
    lastImportEnd = statement.end;
    if (!stylexSources.includes((statement.source as AstNode).value as string)) continue;
    for (const specifier of statement.specifiers as AstNode[]) {
      const local = (specifier.local as AstNode).name as string;
      if (specifier.type === "ImportNamespaceSpecifier") stylexNamespaces.add(local);
      else if (specifier.type === "ImportSpecifier") {
        const imported = (specifier.imported as AstNode).name as string;
        if (imported === "props") stylexProps.add(local);
        if (imported === "stylex") stylexNamespaces.add(local);
      }
    }
  }

  const isStylexSpread = (argument: AstNode) => {
    if (argument.type === "CallExpression") {
      const callee = argument.callee as AstNode;
      if (callee.type === "Identifier") return stylexProps.has(callee.name as string);
      return (
        callee.type === "MemberExpression" &&
        (callee.object as AstNode).type === "Identifier" &&
        stylexNamespaces.has((callee.object as AstNode).name as string) &&
        ((callee.property as AstNode).name as string) === "props"
      );
    }
    // StyleX compiles `props(a, cond && b)` into `{0: {className}, 1: {className}}[!!cond << 0]`.
    return (
      argument.type === "MemberExpression" &&
      argument.computed === true &&
      (argument.object as AstNode).type === "ObjectExpression" &&
      ((argument.object as AstNode).properties as AstNode[]).every(
        (property) => property.type === "Property" && (property.value as AstNode).type === "ObjectExpression",
      )
    );
  };

  const renameToStyled = (opening: AstNode, element: AstNode, name: string, isText: boolean, label: string) => {
    const nameNode = opening.name as AstNode;
    s.overwrite(nameNode.start, nameNode.end, `__NitroStyled __c={${name}}${isText ? " __t" : ""}${label}`);
    const closing = element.closingElement as AstNode | null;
    if (closing != null) {
      const closingName = closing.name as AstNode;
      s.overwrite(closingName.start, closingName.end, "__NitroStyled");
    }
  };

  const elements: AstNode[] = [];
  walk(program, (node) => {
    if (node.type === "JSXElement") elements.push(node);
  });

  for (const element of elements) {
    const opening = element.openingElement as AstNode;
    const name = jsxName(opening.name as AstNode);
    if (!/^[A-Z]/.test(name.split(".").at(-1) ?? "") && !name.includes(".")) continue;
    const attributes = opening.attributes as AstNode[];
    const classAttribute = attributes.find(
      (attribute) => attribute.type === "JSXAttribute" && (attribute.name as AstNode).name === "className",
    );
    const spreads = attributes.filter(
      (attribute) => attribute.type === "JSXSpreadAttribute" && isStylexSpread(attribute.argument as AstNode),
    );
    if (classAttribute === undefined && spreads.length === 0) continue;
    const isText = /Text/.test(name.split(".").at(-1)!) || (options.textComponents ?? []).includes(name);
    // A spread other than StyleX's may carry `layout` or `style`, which the constants would replace.
    const hasNativeProps = attributes.some(
      (attribute) =>
        (attribute.type === "JSXAttribute" &&
          ["layout", "style"].includes((attribute.name as AstNode).name as string)) ||
        (attribute.type === "JSXSpreadAttribute" && !isStylexSpread(attribute.argument as AstNode)),
    );
    const literal = classAttribute === undefined ? undefined : literalText(classAttribute.value as AstNode);

    // A choice between class lists known at build time compiles each one: constants when none can
    // change, so the element skips the runtime, and descriptors otherwise.
    const branches = literal === undefined ? branchesOf(code, classAttribute, spreads) : undefined;
    if (branches !== undefined && options.inspect !== true) {
      const compiled = branches.literals.map((className) => options.compile(className));
      for (const result of compiled) warnings.push(...result.warnings);
      const hoist = (value: unknown) => {
        const id = `__nitroStyle${hoisted.length}`;
        hoisted.push(`const ${id} = ${JSON.stringify(value)};`);
        return id;
      };
      const { start, end } = branches.attribute;
      if (!hasNativeProps && compiled.every((result) => result.kind === "static")) {
        const ids = compiled.map((result) => {
          const { layout, style, text } = result.native;
          return hoist({ ...(layout && { layout }), ...(style && { style }), ...(isText ? text : undefined) });
        });
        s.overwrite(start, end, `{...${branches.select(ids)}}`);
        continue;
      }
      const ids = compiled.map((result) =>
        hoist(result.kind === "static" ? { native: result.native } : result.descriptor),
      );
      s.overwrite(start, end, `__s={${branches.select(ids)}}`);
      usesStyled = true;
      renameToStyled(opening, element, name, isText, "");
      continue;
    }

    let descriptor: string | undefined;
    if (literal !== undefined) {
      const compiled = options.compile(literal);
      warnings.push(...compiled.warnings);
      if (compiled.kind === "static" && spreads.length === 0 && !hasNativeProps && options.inspect !== true) {
        const { layout, style, text } = compiled.native;
        const props = { ...(layout && { layout }), ...(style && { style }), ...(isText ? text : undefined) };
        if (Object.keys(props).length === 0) s.remove(classAttribute!.start, classAttribute!.end);
        else {
          const id = `__nitroStyle${hoisted.length}`;
          hoisted.push(`const ${id} = ${JSON.stringify(props)};`);
          s.overwrite(classAttribute!.start, classAttribute!.end, `{...${id}}`);
        }
        continue;
      }
      const id = `__nitroStyle${hoisted.length}`;
      hoisted.push(
        `const ${id} = ${compiled.kind === "static" ? JSON.stringify({ native: compiled.native }) : JSON.stringify(compiled.descriptor)};`,
      );
      descriptor = id;
    }

    usesStyled = true;
    if (classAttribute !== undefined) {
      const value = classAttribute.value as AstNode | null;
      const expression =
        descriptor ??
        (value?.type === "JSXExpressionContainer"
          ? code.slice((value.expression as AstNode).start, (value.expression as AstNode).end)
          : '""');
      s.overwrite(classAttribute.start, classAttribute.end, `__s={${expression}}`);
    }
    if (spreads.length > 0) {
      const args = spreads.map((spread) =>
        code.slice((spread.argument as AstNode).start, (spread.argument as AstNode).end),
      );
      s.overwrite(spreads[0]!.start, spreads[0]!.end, `__sp={[${args.join(", ")}]}`);
      for (const spread of spreads.slice(1)) s.remove(spread.start, spread.end);
    }
    const label = options.inspect === true && literal !== undefined ? ` __l={${JSON.stringify(literal)}}` : "";
    renameToStyled(opening, element, name, isText, label);
  }

  if (hoisted.length === 0 && !usesStyled) return null;
  const imports = [
    ...(options.sideEffects ?? []).map((module) => `import ${JSON.stringify(module)};`),
    ...(usesStyled ? [`import { Styled as __NitroStyled } from ${JSON.stringify(options.runtime)};`] : []),
  ];
  s.prepend(imports.join("\n") + "\n");
  if (hoisted.length > 0) s.appendLeft(lastImportEnd, `\n${hoisted.join("\n")}\n`);
  return { code: s.toString(), map: s.generateMap({ hires: true, source: filename }), warnings };
}
