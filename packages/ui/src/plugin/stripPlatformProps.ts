import type { Plugin } from "rolldown";
import { SCRIPT_TYPES, UI_PACKAGES, walk, type AstNode } from "./walk";

/**
 * Removes the other platform's prop object from flyck UI components, so
 * `<Button ios={{ ... }} />` ships no `ios` options in an Android bundle and the reverse.
 * Only elements whose component is imported from `@flyck/ui` (or its platform entries)
 * are touched; an app component's own `ios` or `android` prop is left alone.
 */
export function stripPlatformProps(platform: "ios" | "android"): Plugin {
  const other = platform === "ios" ? "android" : "ios";
  return {
    name: "flyck:strip-platform-props",
    transform: {
      filter: { code: "@flyck/ui", moduleType: [...SCRIPT_TYPES] },
      handler(code, _id, meta) {
        const program = this.parse(code, { lang: meta.moduleType as (typeof SCRIPT_TYPES)[number] });
        const components = new Set<string>();
        for (const statement of program.body) {
          if (statement.type !== "ImportDeclaration" || !UI_PACKAGES.includes(statement.source.value)) continue;
          for (const specifier of statement.specifiers) components.add(specifier.local.name);
        }
        if (components.size === 0) return null;
        // Scopes are only worked out for a file that carries the other platform's prop.
        let shadows: BindingScope[] | undefined;
        const removals: [number, number][] = [];
        walk(program as unknown as AstNode, (node) => {
          if (node.type !== "JSXOpeningElement") return;
          const component = rootName(node.name as AstNode);
          if (!components.has(component)) return;
          const props = (node.attributes as AstNode[]).filter(
            (attribute) =>
              attribute.type === "JSXAttribute" &&
              (attribute.name as AstNode).type === "JSXIdentifier" &&
              (attribute.name as AstNode).name === other,
          );
          if (props.length === 0) return;
          shadows ??= localBindings(program as unknown as AstNode);
          if (shadows.some((scope) => scope.start <= node.start && node.end <= scope.end && scope.names.has(component)))
            return;
          for (const attribute of props) removals.push([attribute.start, attribute.end]);
        });
        if (removals.length === 0) return null;
        let output = code;
        for (const [start, end] of removals.sort((a, b) => b[0] - a[0])) {
          output = output.slice(0, start) + output.slice(end);
        }
        return { code: output };
      },
    },
  };
}

/** `Button` for `<Button>`, and `UI` for `<UI.Button>`. */
function rootName(name: AstNode): string {
  if (name.type === "JSXIdentifier") return name.name as string;
  if (name.type === "JSXMemberExpression") return rootName(name.object as AstNode);
  return "";
}

/** Identifiers introduced by a binding pattern, excluding property keys. */
function bindingNames(node: AstNode): string[] {
  switch (node.type) {
    case "Identifier":
      return [node.name as string];
    case "AssignmentPattern":
      return bindingNames(node.left as AstNode);
    case "RestElement":
      return bindingNames(node.argument as AstNode);
    case "ObjectPattern":
      return (node.properties as AstNode[]).flatMap((property) =>
        bindingNames((property.type === "RestElement" ? property.argument : property.value) as AstNode),
      );
    case "ArrayPattern":
      return (node.elements as (AstNode | null)[]).flatMap((item) => (item === null ? [] : bindingNames(item)));
    default:
      return [];
  }
}

interface BindingScope {
  start: number;
  end: number;
  varScope: boolean;
  names: Set<string>;
}

/** Whether a namespace body contributes a value binding. */
function hasNamespaceValue(node: AstNode): boolean {
  switch (node.type) {
    case "TSModuleDeclaration":
      return node.body != null && hasNamespaceValue(node.body as AstNode);
    case "TSModuleBlock":
      return (node.body as AstNode[]).some(hasNamespaceValue);
    case "TSInterfaceDeclaration":
    case "TSTypeAliasDeclaration":
    case "TSImportEqualsDeclaration":
      return false;
    case "ExportNamedDeclaration":
      return (
        node.exportKind !== "type" &&
        (node.declaration == null ||
          (node.declaration as AstNode).type === "TSImportEqualsDeclaration" ||
          hasNamespaceValue(node.declaration as AstNode))
      );
    default:
      return true;
  }
}

/** Collect declarations before checking uses, including bindings declared after the JSX. */
function localBindings(program: AstNode): BindingScope[] {
  const scopes: BindingScope[] = [];
  const namespaceBodies = new Map<AstNode, BindingScope>();
  walk(program, (node) => {
    const functionScope = Array.isArray(node.params);
    const varScope = functionScope || node.type === "Program" || node.type === "TSModuleBlock";
    if (
      varScope ||
      [
        "BlockStatement",
        "ClassExpression",
        "CatchClause",
        "ForStatement",
        "ForInStatement",
        "ForOfStatement",
        "SwitchStatement",
      ].includes(node.type)
    ) {
      const names = functionScope ? (node.params as AstNode[]).flatMap(bindingNames) : [];
      if (node.type === "CatchClause" && node.param) names.push(...bindingNames(node.param as AstNode));
      if ((node.type === "FunctionExpression" || node.type === "ClassExpression") && node.id)
        names.push(...bindingNames(node.id as AstNode));
      const scope = {
        start: node.start,
        end: node.end,
        varScope,
        names: new Set(names),
      };
      scopes.push(scope);
      if (node.type === "TSModuleBlock") namespaceBodies.set(node, scope);
    }
  });
  walk(program, (node) => {
    let names: string[] = [];
    let functionScoped = false;
    if (node.type === "VariableDeclaration") {
      names = (node.declarations as AstNode[]).flatMap((declaration) => bindingNames(declaration.id as AstNode));
      functionScoped = node.kind === "var";
    } else if (node.type === "TSModuleDeclaration" && node.id && !node.global && hasNamespaceValue(node)) {
      let id = node.id as AstNode;
      const body = namespaceBodies.get(node.body as AstNode);
      // For `namespace A.B`, A binds outside the declaration and B is also visible in the body.
      while (id.type === "TSQualifiedName") {
        for (const name of bindingNames(id.right as AstNode)) body?.names.add(name);
        id = id.left as AstNode;
      }
      names = bindingNames(id);
    } else if (["FunctionDeclaration", "ClassDeclaration", "TSEnumDeclaration"].includes(node.type) && node.id) {
      names = bindingNames(node.id as AstNode);
    } else return;
    const scope = scopes
      .filter(
        (scope) =>
          scope.start <= node.start &&
          node.end <= scope.end &&
          (!functionScoped || scope.varScope) &&
          // A function declaration binds in its enclosing scope.
          !(scope.start === node.start && scope.end === node.end),
      )
      .sort((a, b) => a.end - a.start - (b.end - b.start))[0];
    for (const name of names) scope?.names.add(name);
  });
  return scopes;
}
