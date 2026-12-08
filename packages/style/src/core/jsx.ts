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
    const nameNode = opening.name as AstNode;
    const label = options.inspect === true && literal !== undefined ? ` __l={${JSON.stringify(literal)}}` : "";
    s.overwrite(nameNode.start, nameNode.end, `__NitroStyled __c={${name}}${isText ? " __t" : ""}${label}`);
    const closing = element.closingElement as AstNode | null;
    if (closing != null) {
      const closingName = closing.name as AstNode;
      s.overwrite(closingName.start, closingName.end, "__NitroStyled");
    }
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
