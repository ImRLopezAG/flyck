import { Visitor, type ESTree, type VisitorObject } from "rolldown/utils";

/** The runtime entry whose `useT` result is a translator. */
export const TRANSLATOR_MODULE = "@flyck/i18n";

/** The entry whose route factories take option functions that receive `{ t }`. */
export const ROUTER_MODULE = "flyck";
const ROUTE_FACTORIES = new Set([
  "createFileRoute",
  "createLazyFileRoute",
  "createRoute",
  "createLazyRoute",
  "createRootRoute",
  "createRootRouteWithContext",
]);
/** Route options whose function form receives `{ t }`. */
const OPTION_FUNCTIONS: ReadonlySet<string> = new Set(["tab", "screen", "screenOptions", "drawer"]);
/** Inside `headerSearch`, the placeholder function receives `{ t }` too. */
const PLACEHOLDER: ReadonlySet<string> = new Set(["placeholder"]);

type Scope = {
  parent?: Scope;
  functionScope: boolean;
  bindings: Map<string, Binding>;
};

export interface Binding {
  readonly name: string;
  factory?: "react" | "server" | "email";
  translator?: "react" | "server" | "email";
  invalid?: boolean;
  /** A flyck route factory, such as `createFileRoute`. */
  routeFactory?: boolean;
  /** The whole argument of a route option function, whose `t` member is a translator. */
  optionArgs?: boolean;
}

export function unwrap(node: ESTree.Expression): ESTree.Expression {
  switch (node.type) {
    case "ParenthesizedExpression":
    case "TSAsExpression":
    case "TSSatisfiesExpression":
    case "TSNonNullExpression":
    case "TSTypeAssertion":
    case "TSInstantiationExpression":
      return unwrap(node.expression);
    default:
      return node;
  }
}

/** Pass one collects every declaration. Resolution never depends on visit order. */
export function analyzeBindings(program: ESTree.Program) {
  const root: Scope = { functionScope: true, bindings: new Map() };
  let scope = root;
  const calls: { node: ESTree.CallExpression; scope: Scope }[] = [];

  const declarations: {
    node: ESTree.VariableDeclarator;
    kind: ESTree.VariableDeclarationKind;
    scope: Scope;
  }[] = [];

  const references: {
    node: Extract<ESTree.Node, { type: "Identifier" }>;
    scope: Scope;
  }[] = [];

  const ignored = new Set<ESTree.Node>();
  const allowed = new Set<ESTree.Node>();
  const members: { node: ESTree.MemberExpression; scope: Scope }[] = [];
  const memberWrites = new Set<ESTree.Node>();

  const isControlName = (name: string) => name === "locale" || name === "setLocale";

  const isControlPattern = (node: ESTree.BindingPattern) =>
    node.type === "ObjectPattern" &&
    node.properties.length > 0 &&
    node.properties.every(
      (item) =>
        item.type === "Property" &&
        !item.computed &&
        item.key.type === "Identifier" &&
        isControlName(item.key.name) &&
        item.value.type === "Identifier",
    );

  const functionBodies = new Set<ESTree.Node>();
  const functionScopes = new Map<ESTree.Node, Scope>();
  const exported: { node: ESTree.BindingIdentifier; scope: Scope }[] = [];
  const mutations: { node: ESTree.IdentifierReference; scope: Scope }[] = [];
  const issues: { node: ESTree.Node; reason: string }[] = [];

  const resolve = (name: string, from: Scope): Binding | undefined =>
    from.bindings.get(name) ?? (from.parent && resolve(name, from.parent));

  const declare = (name: string, target = scope) => {
    const existing = target.bindings.get(name);

    if (existing) return existing;
    const binding: Binding = { name };
    target.bindings.set(name, binding);

    return binding;
  };

  const pattern = (
    node: ESTree.BindingPattern | ESTree.BindingRestElement | ESTree.ParamPattern,
    target = scope,
  ): void => {
    switch (node.type) {
      case "Identifier":
        ignored.add(node);
        declare(node.name, target);
        break;
      case "RestElement":
        pattern(node.argument, target);
        break;
      case "TSParameterProperty":
        pattern(node.parameter, target);
        break;
      case "AssignmentPattern":
        pattern(node.left, target);
        break;
      case "ArrayPattern":
        for (const item of node.elements) if (item) pattern(item, target);
        break;
      case "ObjectPattern":
        for (const item of node.properties) {
          if (item.type === "Property") {
            if (!item.computed) ignored.add(item.key);
            pattern(item.value, target);
          } else pattern(item, target);
        }

        break;
    }
  };

  const write = (node: ESTree.AssignmentTargetMaybeDefault | ESTree.AssignmentTargetRest): void => {
    switch (node.type) {
      case "Identifier":
        mutations.push({ node, scope });
        break;
      case "MemberExpression":
        memberWrites.add(node);
        break;
      case "RestElement":
        write(node.argument);
        break;
      case "AssignmentPattern":
        write(node.left);
        break;
      case "ArrayPattern":
        for (const item of node.elements) if (item) write(item);
        break;
      case "ObjectPattern":
        for (const item of node.properties) write(item.type === "Property" ? item.value : item);
        break;
      case "TSAsExpression":
      case "TSSatisfiesExpression":
      case "TSNonNullExpression":
      case "TSTypeAssertion": {
        const value = unwrap(node);

        if (value.type === "Identifier") mutations.push({ node: value, scope });

        if (value.type === "MemberExpression") memberWrites.add(value);
        break;
      }
    }
  };

  const switches: { entered: boolean }[] = [];

  const enter = (functionScope = false) => {
    scope = { parent: scope, functionScope, bindings: new Map() };
  };

  const leave = () => {
    if (scope.parent) scope = scope.parent;
  };

  const enterFunction = (node: ESTree.Function | ESTree.ArrowFunctionExpression) => {
    if (node.type === "FunctionDeclaration" && node.id && !node.declare) {
      ignored.add(node.id);
      declare(node.id.name);
    }

    enter(true);
    functionScopes.set(node, scope);

    if (node.body?.type === "BlockStatement") functionBodies.add(node.body);

    if (node.type === "FunctionExpression" && node.id) {
      ignored.add(node.id);
      declare(node.id.name);
    }

    for (const param of node.params) pattern(param);
  };

  let typeDepth = 0;

  const enterType = () => {
    typeDepth++;
  };

  const leaveType = () => {
    typeDepth--;
  };

  const visitor: VisitorObject = {
    ImportDeclaration(node) {
      if (node.importKind === "type") {
        for (const s of node.specifiers) {
          ignored.add(s.local);

          if (s.type === "ImportSpecifier") ignored.add(s.imported);
        }

        return;
      }

      for (const s of node.specifiers) {
        ignored.add(s.local);

        if (s.type === "ImportSpecifier") {
          ignored.add(s.imported);

          if (s.importKind === "type") continue;
        }

        const b = declare(s.local.name);

        if (s.type === "ImportSpecifier") {
          const name = s.imported.type === "Identifier" ? s.imported.name : s.imported.value;

          if (node.source.value === TRANSLATOR_MODULE && name === "useT") b.factory = "react";

          if (node.source.value === ROUTER_MODULE && ROUTE_FACTORIES.has(name)) b.routeFactory = true;
        }
      }
    },
    VariableDeclaration(node) {
      if (node.declare) {
        for (const d of node.declarations) pattern(d.id, { functionScope: false, bindings: new Map() });

        return;
      }

      let target = scope;

      if (node.kind === "var") while (!target.functionScope && target.parent) target = target.parent;

      for (const d of node.declarations) {
        pattern(d.id, target);
        declarations.push({ node: d, kind: node.kind, scope });
      }
    },
    FunctionDeclaration: enterFunction,
    "FunctionDeclaration:exit": leave,
    FunctionExpression: enterFunction,
    "FunctionExpression:exit": leave,
    ArrowFunctionExpression: enterFunction,
    "ArrowFunctionExpression:exit": leave,
    BlockStatement(node) {
      enter(functionBodies.has(node));
    },
    "BlockStatement:exit": leave,
    CatchClause(node) {
      enter();

      if (node.param) pattern(node.param);
    },
    "CatchClause:exit": leave,
    ForStatement() {
      enter();
    },
    "ForStatement:exit": leave,
    ForInStatement(node) {
      enter();

      if (node.left.type !== "VariableDeclaration") write(node.left);
    },
    "ForInStatement:exit": leave,
    ForOfStatement(node) {
      enter();

      if (node.left.type !== "VariableDeclaration") write(node.left);
    },
    "ForOfStatement:exit": leave,
    // The discriminant runs before the switch's shared case scope exists.
    SwitchStatement() {
      switches.push({ entered: false });
    },
    SwitchCase() {
      const current = switches.at(-1)!;

      if (!current.entered) {
        enter();
        current.entered = true;
      }
    },
    "SwitchStatement:exit"() {
      if (switches.pop()!.entered) leave();
    },
    ClassDeclaration(node) {
      if (node.id && !node.declare) {
        ignored.add(node.id);
        declare(node.id.name);
      }

      enter();

      if (node.id) declare(node.id.name);
    },
    "ClassDeclaration:exit": leave,
    ClassExpression(node) {
      enter();

      if (node.id) {
        ignored.add(node.id);
        declare(node.id.name);
      }
    },
    "ClassExpression:exit": leave,
    StaticBlock() {
      enter(true);
    },
    "StaticBlock:exit": leave,
    TSEnumDeclaration(node) {
      ignored.add(node.id);

      if (!node.declare) declare(node.id.name);
      enter();

      for (const member of node.body.members) {
        if (!member.computed) {
          ignored.add(member.id);

          if (member.id.type === "Identifier") declare(member.id.name);
          else if (member.id.type === "Literal") declare(member.id.value);
        }
      }
    },
    "TSEnumDeclaration:exit": leave,
    TSTypeReference: enterType,
    "TSTypeReference:exit": leaveType,
    TSTypeQuery: enterType,
    "TSTypeQuery:exit": leaveType,
    TSDeclareFunction: enterType,
    "TSDeclareFunction:exit": leaveType,
    TSModuleDeclaration(node) {
      if (!node.declare && !node.global && node.id.type === "Identifier") {
        ignored.add(node.id);
        declare(node.id.name);
      }

      enter(true);
    },
    "TSModuleDeclaration:exit": leave,
    TSImportEqualsDeclaration(node) {
      ignored.add(node.id);

      if (node.importKind !== "type") declare(node.id.name);
    },
    LabeledStatement(node) {
      ignored.add(node.label);
    },
    BreakStatement(node) {
      if (node.label) ignored.add(node.label);
    },
    ContinueStatement(node) {
      if (node.label) ignored.add(node.label);
    },
    ExportNamedDeclaration(node) {
      if (node.exportKind === "type") {
        for (const s of node.specifiers) ignored.add(s.local);
      }

      if (node.declaration?.type === "VariableDeclaration") {
        for (const d of node.declaration.declarations)
          if (d.id.type === "Identifier") exported.push({ node: d.id, scope });
      }
    },
    ExportSpecifier(node) {
      ignored.add(node.exported);

      if (node.exportKind === "type") ignored.add(node.local);
    },
    TSTypeAnnotation: enterType,
    "TSTypeAnnotation:exit": leaveType,
    TSTypeAliasDeclaration: enterType,
    "TSTypeAliasDeclaration:exit": leaveType,
    TSInterfaceDeclaration: enterType,
    "TSInterfaceDeclaration:exit": leaveType,
    TSTypeParameterDeclaration: enterType,
    "TSTypeParameterDeclaration:exit": leaveType,
    TSTypeParameterInstantiation: enterType,
    "TSTypeParameterInstantiation:exit": leaveType,
    Identifier(node) {
      if (!typeDepth) references.push({ node, scope });
    },
    MemberExpression(node) {
      members.push({ node, scope });

      if (!node.computed) ignored.add(node.property);
    },
    UnaryExpression(node) {
      if (node.operator === "delete") memberWrites.add(unwrap(node.argument));
    },
    Property(node) {
      if (!node.computed) ignored.add(node.key);
    },
    MethodDefinition(node) {
      if (!node.computed) ignored.add(node.key);
    },
    PropertyDefinition(node) {
      if (!node.computed) ignored.add(node.key);
    },
    CallExpression(node) {
      calls.push({ node, scope });
    },
    AssignmentExpression(node) {
      write(node.left);
    },
    UpdateExpression(node) {
      write(node.argument);
    },
  };

  new Visitor(visitor).visit(program);

  // Imported factories can be invalidated before any result provenance is assigned.
  for (const ref of mutations) {
    const b = resolve(ref.node.name, ref.scope);

    if (b?.factory) {
      b.invalid = true;
      issues.push({
        node: ref.node,
        reason: "Reassignment of an i18n binding is unsupported",
      });
    }
  }

  // Pass two binds factory results to the resolved imported binding, not its spelling.
  const factoryCalls = new Set<ESTree.CallExpression>();

  for (const d of declarations) {
    if (!d.node.init) continue;
    let init = unwrap(d.node.init);
    const awaited = init.type === "AwaitExpression";

    if (init.type === "AwaitExpression") init = unwrap(init.argument);

    if (init.type !== "CallExpression") continue;
    const callee = unwrap(init.callee);

    if (callee.type !== "Identifier") continue;
    const factory = resolve(callee.name, d.scope);

    if (!factory?.factory || factory.invalid) continue;
    allowed.add(callee);
    factoryCalls.add(init);

    if (
      d.kind !== "const" ||
      (d.node.id.type !== "Identifier" && !(factory.factory === "react" && isControlPattern(d.node.id))) ||
      (factory.factory !== "email" && init.arguments.length > 0) ||
      (factory.factory === "email" && init.arguments.length !== 1) ||
      init.optional ||
      (awaited && factory.factory === "react")
    ) {
      issues.push({
        node: d.node,
        reason:
          "Factory result requires a direct const callable binding and no factory arguments (only server factories may be awaited)",
      });
      continue;
    }

    if (d.node.id.type === "Identifier") resolve(d.node.id.name, d.scope)!.translator = factory.factory;
  }

  // The `{ t }` argument of a route's `tab`, `screen`, `screenOptions` and `drawer` functions, in the options
  // passed to a flyck route factory: `createRoute({...})` or `createFileRoute("/x")({...})`.
  const isRouteFactory = (callee: ESTree.Expression, from: Scope): boolean => {
    const target = unwrap(callee);

    if (target.type === "Identifier") return resolve(target.name, from)?.routeFactory === true;

    return target.type === "CallExpression" && isRouteFactory(target.callee as ESTree.Expression, from);
  };

  // Marks the `t` an option function receives: its destructured `t`, or its whole argument.
  const markOptionFunction = (fn: ESTree.ArrowFunctionExpression | ESTree.Function) => {
    const param = fn.params[0];
    const fnScope = functionScopes.get(fn);

    if (!param || !fnScope) return;

    if (param.type === "Identifier") {
      const binding = fnScope.bindings.get(param.name);

      if (binding) binding.optionArgs = true;

      return;
    }

    if (param.type !== "ObjectPattern") return;

    for (const item of param.properties) {
      if (
        item.type === "Property" &&
        !item.computed &&
        item.key.type === "Identifier" &&
        item.key.name === "t" &&
        item.value.type === "Identifier"
      ) {
        const binding = fnScope.bindings.get(item.value.name);

        if (binding) binding.translator = "react";
      }
    }
  };

  // Walks route options: the `tab`, `screen` and `screenOptions` functions, and the header search
  // `placeholder` function inside their objects or their functions' returned objects.
  const visitOptions = (node: ESTree.Expression, functionKeys: ReadonlySet<string>) => {
    const options = unwrap(node);

    if (options.type !== "ObjectExpression") return;

    for (const property of options.properties) {
      if (property.type !== "Property" || property.computed) continue;
      // `'screenOptions': …` names the same option as `screenOptions: …`.
      const key =
        property.key.type === "Identifier"
          ? property.key.name
          : property.key.type === "Literal" && typeof property.key.value === "string"
            ? property.key.value
            : undefined;
      if (key === undefined) continue;
      const value = unwrap(property.value as ESTree.Expression);
      const nested = key === "headerSearch" ? PLACEHOLDER : OPTION_FUNCTIONS.has(key) ? OPTION_FUNCTIONS : undefined;

      if ((value.type === "ArrowFunctionExpression" || value.type === "FunctionExpression") && functionKeys.has(key)) {
        markOptionFunction(value);

        if (value.body !== null && value.body.type !== "BlockStatement") visitOptions(value.body, OPTION_FUNCTIONS);
      } else if (nested !== undefined) visitOptions(value, nested);
    }
  };

  for (const call of calls) {
    if (!isRouteFactory(call.node.callee as ESTree.Expression, call.scope)) continue;

    for (const argument of call.node.arguments) {
      if (argument.type !== "SpreadElement") visitOptions(argument, OPTION_FUNCTIONS);
    }
  }

  for (const ref of mutations) {
    const b = resolve(ref.node.name, ref.scope);

    if (b?.translator || b?.optionArgs) {
      b.invalid = true;
      issues.push({
        node: ref.node,
        reason: "Reassignment of an i18n binding is unsupported",
      });
    }
  }

  const translatorCalls: ESTree.CallExpression[] = [];

  for (const { node, scope: from } of members) {
    const object = unwrap(node.object);

    if (
      !node.computed &&
      !node.optional &&
      !memberWrites.has(node) &&
      node.property.type === "Identifier" &&
      isControlName(node.property.name) &&
      object.type === "Identifier"
    ) {
      const binding = resolve(object.name, from);

      if (binding?.translator === "react" && !binding.invalid) allowed.add(object);
    }
  }

  for (const d of declarations) {
    if (d.kind !== "const" || !d.node.init || !isControlPattern(d.node.id)) continue;
    const init = unwrap(d.node.init);

    if (init.type === "Identifier") {
      const binding = resolve(init.name, d.scope);

      if (binding?.translator === "react" && !binding.invalid) allowed.add(init);
    }
  }

  for (const call of calls) {
    const callee = unwrap(call.node.callee);

    // `args.t('…')` in a route option function that keeps its argument whole.
    if (callee.type === "MemberExpression") {
      const object = unwrap(callee.object);

      if (
        !callee.computed &&
        callee.property.type === "Identifier" &&
        callee.property.name === "t" &&
        object.type === "Identifier"
      ) {
        const owner = resolve(object.name, call.scope);

        if (owner?.optionArgs && !owner.invalid) translatorCalls.push(call.node);
      }

      continue;
    }

    if (callee.type !== "Identifier") continue;
    const binding = resolve(callee.name, call.scope);

    if (binding?.translator) {
      allowed.add(callee);

      if (!binding.invalid) translatorCalls.push(call.node);
    } else if (binding?.factory) {
      if (!factoryCalls.has(call.node))
        issues.push({
          node: call.node,
          reason: "Factory must initialize a direct const callable binding",
        });
      allowed.add(callee);
    } else {
      let outer = call.scope.parent;

      while (outer) {
        if (outer.bindings.get(callee.name)?.translator) {
          issues.push({
            node: callee,
            reason: "Call shadows a recognized translator binding",
          });
          break;
        }

        outer = outer.parent;
      }
    }
  }

  for (const ref of exported) {
    const b = resolve(ref.node.name, ref.scope);

    if (b?.translator || b?.factory)
      issues.push({
        node: ref.node,
        reason: "Exporting an i18n callable escapes its supported local binding",
      });
  }

  for (const ref of references) {
    if (ignored.has(ref.node) || allowed.has(ref.node)) continue;
    const b = resolve(ref.node.name, ref.scope);

    if (b?.translator || b?.factory)
      issues.push({
        node: ref.node,
        reason: "Escaping or aliasing an i18n callable is unsupported",
      });
  }

  return { calls: translatorCalls, issues };
}
