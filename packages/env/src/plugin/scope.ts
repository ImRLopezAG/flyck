type AnyNode = { type: string; [key: string]: any };

interface Scope {
  parent: Scope | undefined;
  names: Set<string>;
  /** Function and module scopes receive `var` declarations. */
  hoists: boolean;
}

function isNode(value: unknown): value is AnyNode {
  return typeof value === "object" && value !== null && typeof (value as AnyNode).type === "string";
}

function children(node: AnyNode): unknown[] {
  const out: unknown[] = [];
  for (const [key, value] of Object.entries(node)) {
    if (key === "parent") continue;
    // Arrays can hold null for holes, as in `[, b]` or `[1, , 2]`.
    if (Array.isArray(value)) out.push(...value.filter(isNode));
    else if (isNode(value)) out.push(value);
  }
  return out;
}

/** The names a binding pattern declares: `a`, `{ a, b: c }`, `[d, ...e]`, `f = 1`. */
function patternNames(pattern: unknown, out: string[] = []): string[] {
  if (!isNode(pattern)) return out;
  switch (pattern.type) {
    case "Identifier":
      out.push(pattern.name);
      break;
    case "ObjectPattern":
      for (const property of pattern.properties) {
        patternNames(property.type === "RestElement" ? property.argument : property.value, out);
      }
      break;
    case "ArrayPattern":
      for (const element of pattern.elements) patternNames(element, out);
      break;
    case "RestElement":
      patternNames(pattern.argument, out);
      break;
    case "AssignmentPattern":
      patternNames(pattern.left, out);
      break;
    case "TSParameterProperty":
      patternNames(pattern.parameter, out);
      break;
  }
  return out;
}

const BLOCK_SCOPES = new Set(["BlockStatement", "ForStatement", "ForInStatement", "ForOfStatement", "SwitchStatement"]);

/**
 * Finds the identifiers in `program` that refer to one of the module-level bindings in
 * `names` (such as an import), skipping any that a function parameter, `let`/`const`/`var`,
 * catch parameter, class or function name in an inner scope shadows.
 */
export function moduleBindingReferences(program: AnyNode, names: ReadonlySet<string>): (target: AnyNode) => boolean {
  const root: Scope = { parent: undefined, names: new Set(), hoists: true };
  const scopes = new Map<AnyNode, Scope>([[program, root]]);
  const scopeOf = new Map<AnyNode, Scope>();
  const child = (parent: Scope, hoists: boolean): Scope => ({ parent, names: new Set(), hoists });
  const declare = (scope: Scope, pattern: unknown) => {
    for (const name of patternNames(pattern)) scope.names.add(name);
  };
  const hoistTarget = (scope: Scope): Scope => {
    let current = scope;
    while (!current.hoists && current.parent !== undefined) current = current.parent;
    return current;
  };

  const collect = (node: AnyNode, scope: Scope): void => {
    scopeOf.set(node, scope);
    let inner = scope;
    switch (node.type) {
      case "FunctionDeclaration":
      case "FunctionExpression":
      case "ArrowFunctionExpression":
        if (node.type === "FunctionDeclaration" && node.id) declare(scope, node.id);
        inner = child(scope, true);
        if (node.type === "FunctionExpression" && node.id) declare(inner, node.id);
        for (const param of node.params ?? []) declare(inner, param);
        break;
      case "ClassDeclaration":
      case "ClassExpression":
        if (node.type === "ClassDeclaration" && node.id) declare(scope, node.id);
        inner = child(scope, false);
        if (node.type === "ClassExpression" && node.id) declare(inner, node.id);
        break;
      case "StaticBlock":
      // A namespace body is a function scope in the emitted code, so it receives `var` too.
      case "TSModuleBlock":
        inner = child(scope, true);
        break;
      case "CatchClause":
        inner = child(scope, false);
        declare(inner, node.param);
        break;
      case "VariableDeclaration":
        for (const declarator of node.declarations) {
          declare(node.kind === "var" ? hoistTarget(scope) : scope, declarator.id);
        }
        break;
      case "ImportDeclaration":
        for (const specifier of node.specifiers ?? []) declare(root, specifier.local);
        break;
      case "TSEnumDeclaration":
      case "TSImportEqualsDeclaration":
        if (node.id) declare(scope, node.id);
        break;
      default:
        if (BLOCK_SCOPES.has(node.type)) inner = child(scope, false);
    }
    if (inner !== scope) scopes.set(node, inner);
    for (const next of children(node)) collect(next as AnyNode, inner);
  };
  for (const next of children(program)) collect(next as AnyNode, root);

  return (target) => {
    if (target.type !== "Identifier" || !names.has(target.name)) return false;
    let scope = scopeOf.get(target);
    while (scope !== undefined && !scope.names.has(target.name)) scope = scope.parent;
    return scope === root;
  };
}
