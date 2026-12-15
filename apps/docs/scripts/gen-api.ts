/**
 * Generates content/docs/reference/*.mdx from the public entry points of `flyck` and every
 * `@flyck/*` package in the workspace.
 *
 * Reads each packages/<name>/package.json `exports`, loads each subpath's source entry into the
 * TypeScript checker (through `fumadocs-typescript`) and writes one section per export: its kind,
 * its doc comment, its signature, and a Fumadocs `TypeTable` of its parameters, props or members.
 * Exports re-exported from other packages get one line each, linking to their docs, and exports
 * without a doc comment are listed at the end of their page. The output is committed so the docs
 * build does not depend on this script.
 *
 * Run with: bun run gen:api (from apps/docs). Under Bun, TypeScript's sync API talks to the compiler
 * through FIFOs instead of Node's pipe handles: see patches/typescript@7.1.0-beta.patch.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { basename, dirname, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createGenerator, createProject, type DocEntry, type Project } from "fumadocs-typescript";

const docsRoot = resolve(import.meta.dirname, "..");
const repoRoot = resolve(docsRoot, "../..");
const packagesRoot = resolve(repoRoot, "packages");
const outDir = join(docsRoot, "content/docs/reference");
const cacheDir = join(docsRoot, "node_modules/.cache/gen-api");

// `typescript/sync` is the API of the TypeScript that fumadocs-typescript depends on, not the workspace's.
const fumadocsRequire = createRequire(fileURLToPath(import.meta.resolve("fumadocs-typescript")));
const ts = (await import(pathToFileURL(fumadocsRequire.resolve("typescript/sync")).href)) as TsSync;
const { SyntaxKind } = (await import(pathToFileURL(fumadocsRequire.resolve("typescript/ast")).href)) as {
  SyntaxKind: Record<string, number> & Record<number, string>;
};

type TsProject = NonNullable<ReturnType<Project["getSourceFile"]>>["project"];
type Checker = TsProject["checker"];
type TsSymbol = ReturnType<Checker["getExportsOfModule"]>[number];
type TsSignature = ReturnType<Checker["getSignaturesOfType"]>[number];
type TsType = ReturnType<TsSignature["getReturnType"]>;
type TsNode = NonNullable<ReturnType<TsSymbol["declarations"][number]["resolve"]>>;
interface TsSync {
  SymbolFlags: Record<string, number>;
  SignatureKind: { Call: number };
  TypeFlags: Record<string, number>;
  TypeFormatFlags: Record<string, number>;
  isUnionType(type: TsType): boolean;
  isIntersectionType(type: TsType): boolean;
  isObjectType(type: TsType): boolean;
}
/** The fields of AST nodes this script reads; the API's node types are a union too wide to narrow here. */
interface NodeFields {
  name?: { getText(): string };
  body?: { pos: number };
  type?: { end: number };
  members?: { pos: number };
  initializer?: { getText(): string };
  questionToken?: unknown;
  dotDotDotToken?: unknown;
}
const fields = (node: TsNode) => node as unknown as NodeFields;

const { SymbolFlags, SignatureKind, TypeFlags, TypeFormatFlags } = ts;
const NO_TRUNCATION = TypeFormatFlags.NoTruncation! | TypeFormatFlags.UseAliasDefinedOutsideCurrentScope!;

type Group = "Components" | "Hooks" | "Functions" | "Classes" | "Constants" | "Types";
const GROUPS: Group[] = ["Components", "Hooks", "Functions", "Classes", "Constants", "Types"];

/** A row of `<ApiTable>` (src/components/api.tsx). */
interface ApiRow {
  name: string;
  type: string;
  fullType?: string;
  description?: string;
  default?: string;
  required?: boolean;
  deprecated?: boolean;
  returns?: string;
}

interface ApiTableData {
  title: string;
  rows: ApiRow[];
  /** the props a table leaves out, by the package declaring them */
  inherited?: Map<string, string[]>;
  /** a type the virtual module expands into rows after the export pass */
  pending?: string;
}

interface ApiItem {
  name: string;
  group: Group;
  kind: string;
  doc: string;
  tags: { name: string; text: string }[];
  signature: string;
  path: string;
  line: number;
  tables: ApiTableData[];
}

interface ExternalItem {
  name: string;
  from: string;
  kind: "function" | "class" | "interface" | "type" | "variable";
  summary: string;
}

// ---------------------------------------------------------------- entry points

interface PackageJson {
  name: string;
  exports: Record<string, string | { types?: string; import?: string }>;
}

/** Maps a `dist/**.d.ts` or `src/**.ts` export target of the package in `folder` to its source entry. */
function sourceFor(folder: string, target: string): string | undefined {
  for (const candidate of [target, target.replace(/^\.\/dist\/flyck\//, "./dist/")]) {
    const base = resolve(folder, candidate.replace(/^\.\/dist\//, "./src/").replace(/\.(d\.ts|c?js)$/, ""));
    if (existsSync(base) && /\.tsx?$/.test(base)) return base;
    for (const ext of [".ts", ".tsx", "/index.ts", "/index.tsx"]) if (existsSync(base + ext)) return base + ext;
  }
  return undefined;
}

/** The reference page of one entry point: the core keeps its short slugs, a package's are prefixed. */
function slugFor(packageName: string, subpath: string): string {
  const rest = subpath === "." ? "" : subpath.slice(2).replace(/\//g, "-");
  if (packageName === "flyck") return rest === "" ? "flyck" : rest;
  const short = packageName.replace("@flyck/", "");
  return rest === "" ? short : `${short}-${rest}`;
}

/** Entry points that are plumbing for the build, not API a user imports. */
const SKIPPED_SUBPATHS = new Set(["./package.json", "./register", "./cli", "./entry"]);

/**
 * Entry points that are not public API in any package: the core's private surface for its own
 * packages, and `./hot`, the dev server's route hot update runtime that only route files import.
 */
const PRIVATE_SUBPATHS = new Set(["./internal", "./hot"]);

/** Test-only entry points (`@flyck/testing` and every `testing` subpath), listed apart from the public API. */
const isTestingEntry = (packageName: string, subpath: string) =>
  packageName === "@flyck/testing" || subpath === "./testing" || subpath.endsWith("/testing");

const workspacePackages = readdirSync(packagesRoot)
  .map((folder) => join(packagesRoot, folder, "package.json"))
  .filter((file) => existsSync(file))
  .map((file) => ({ folder: dirname(file), json: JSON.parse(readFileSync(file, "utf8")) as PackageJson }))
  .filter(({ json }) => json.name === "flyck" || json.name.startsWith("@flyck/"))
  .sort((a, b) =>
    a.json.name === "flyck" ? -1 : b.json.name === "flyck" ? 1 : a.json.name.localeCompare(b.json.name),
  );

/**
 * Every workspace import specifier mapped to its source, so a package's imports of `flyck` and the
 * other packages resolve without building their `dist` first.
 */
const workspacePaths: Record<string, string[]> = {};
for (const { folder, json } of workspacePackages) {
  for (const [subpath, target] of Object.entries(json.exports ?? {})) {
    const types = typeof target === "string" ? target : (target.types ?? target.import);
    const source = types ? sourceFor(folder, types) : undefined;
    if (source) workspacePaths[subpath === "." ? json.name : `${json.name}/${subpath.slice(2)}`] = [source];
  }
}

/** A tsconfig extending the package's own, with the workspace imports mapped to their sources. */
function tsconfigFor(folder: string): string {
  mkdirSync(cacheDir, { recursive: true });
  const file = join(cacheDir, `${basename(folder)}.tsconfig.json`);
  const own = join(folder, "tsconfig.json");
  writeFileSync(
    file,
    JSON.stringify({
      ...(existsSync(own) ? { extends: own } : {}),
      compilerOptions: { paths: workspacePaths, noEmit: true },
    }),
  );
  return file;
}

// ---------------------------------------------------------------- reading exports

const TS_FILE = /\.(d\.)?[cm]?tsx?$/;

/** The package declaring `file`; TypeScript's own `lib.*.d.ts` files, whose path differs per platform, are `lib`. */
function packageOf(file: string): string {
  if (/\/lib\.[\w.]*\.d\.ts$/.test(file) && /\/(@typescript\/|typescript\/)/.test(file)) return "lib";
  const rest = file.slice(file.lastIndexOf("/node_modules/") + "/node_modules/".length).split("/");
  return rest[0]!.startsWith("@") ? `${rest[0]}/${rest[1]}` : rest[0]!;
}

function lineOf(text: string, pos: number): number {
  let line = 1;
  for (let i = 0; i < pos; i++) if (text.charCodeAt(i) === 10) line++;
  return line;
}

function dedent(text: string): string {
  const lines = text.split("\n");
  const indent = Math.min(
    ...lines
      .slice(1)
      .filter((line) => line.trim())
      .map((line) => /^\s*/.exec(line)![0].length),
    Number.POSITIVE_INFINITY,
  );
  if (!Number.isFinite(indent) || indent === 0) return text;
  const closing = /^\s*/.exec(lines.at(-1) ?? "")![0].length;
  const cut = Math.min(indent, closing);
  return [lines[0], ...lines.slice(1).map((line) => line.slice(cut))].join("\n");
}

const MAX_SIGNATURE_LINES = 40;

function clip(text: string): string {
  const lines = text.split("\n");
  return lines.length <= MAX_SIGNATURE_LINES ? text : [...lines.slice(0, MAX_SIGNATURE_LINES), "  // …"].join("\n");
}

/** The source of a declaration up to its body: the signature its author wrote. */
function declarationText(node: TsNode, checker: Checker, name: string, type: TsType | undefined): string {
  const sf = node.getSourceFile();
  const start = node.getStart();
  const node_ = fields(node);
  const kind = SyntaxKind[node.kind];
  const strip = (text: string) =>
    dedent(
      text
        .replace(/^[ \t]*\/\*\*[\s\S]*?\*\/[ \t]*\n/gm, "")
        .trim()
        .replace(/^(export\s+)?(default\s+)?(declare\s+)?/, "")
        .replace(/\s*;$/, ""),
    );
  switch (kind) {
    case "FunctionDeclaration": {
      const text = strip(sf.text.slice(start, node_.body ? node_.body.pos : node.end));
      if (node_.type) return text;
      // No annotation: show the return type TypeScript infers.
      const returns = checker.getSignatureFromDeclaration(node as never)?.getReturnType();
      return returns ? `${text}: ${checker.typeToString(returns, node)}` : text;
    }
    case "VariableDeclaration": {
      if (node_.type) return `const ${strip(sf.text.slice(start, node_.type.end))}`;
      if (!type) return `const ${name}: unknown`;
      const text = checker.typeToString(type, node);
      if (text.length <= 100 || !isExpandable(type, checker) || ts.isUnionType(type)) return `const ${name}: ${text}`;
      // An object of functions, like `spotlight`: one member per line.
      const members = checker.getPropertiesOfType(type).map((member) => {
        const optional = (member.flags & SymbolFlags.Optional!) !== 0 ? "?" : "";
        return `  ${member.name}${optional}: ${checker.typeToString(checker.getTypeOfSymbolAtLocation(member, node), node)};`;
      });
      return `const ${name}: {\n${members.join("\n")}\n}`;
    }
    case "InterfaceDeclaration":
    case "ClassDeclaration":
      return `${strip(sf.text.slice(start, node_.members ? node_.members.pos : node.end)).replace(/\s*\{$/, "")} { … }`;
    default:
      return strip(sf.text.slice(start, node.end));
  }
}

/** The short form of a type in a table row, after `getSimpleForm` of fumadocs-typescript. */
function simpleType(type: TsType, checker: Checker, location: TsNode | undefined, noUndefined = false): string {
  if ((type.flags & TypeFlags.Undefined!) !== 0 && noUndefined) return "";
  const alias = type.getAliasSymbol();
  if (alias) {
    const args = type.getAliasTypeArguments();
    return args.length === 0
      ? alias.name
      : `${alias.name}<${args.map((arg) => simpleType(arg, checker, location)).join(", ")}>`;
  }
  const full = checker.typeToString(type, location, TypeFormatFlags.UseAliasDefinedOutsideCurrentScope!);
  if (ts.isUnionType(type)) {
    const members = (type as unknown as { getTypes(): TsType[] })
      .getTypes()
      .filter((member) => !noUndefined || (member.flags & TypeFlags.Undefined!) === 0);
    if (members.length === 1) return simpleType(members[0]!, checker, location);
    if (members.every((member) => (member.flags & TypeFlags.BooleanLiteral!) !== 0)) return "boolean";
    const parts = members.map((member) => simpleType(member, checker, location));
    const joined = parts.join(" | ");
    return joined.length <= 48 ? joined : "union";
  }
  if (full.length <= 48) return full;
  if (ts.isObjectType(type)) {
    if (checker.isTupleType(type)) return "tuple";
    if (checker.isArrayType(type)) return "array";
    if (checker.getSignaturesOfType(type, SignatureKind.Call).length > 0) return "function";
    return "object";
  }
  return full.length <= 80 ? full : `${full.slice(0, 77)}…`;
}

const MAX_TYPE = 1200;
const fullType = (checker: Checker, type: TsType, location: TsNode | undefined) => {
  const text = cleanType(checker.typeToString(type, location, NO_TRUNCATION));
  return text.length <= MAX_TYPE ? text : `${text.slice(0, MAX_TYPE)}…`;
};

/** Whether a parameter's type is an object worth expanding into a table of its props. */
function isExpandable(type: TsType, checker: Checker): boolean {
  const target = checker.getNonNullableType(type);
  if (!ts.isObjectType(target) && !ts.isIntersectionType(target)) return false;
  if (checker.isArrayType(target) || checker.isTupleType(target)) return false;
  if (checker.getSignaturesOfType(target, SignatureKind.Call).length > 0) return false;
  return checker.getPropertiesOfType(target).length > 0;
}

function paramTags(tags: { name: string; text: string }[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const tag of tags) {
    if (tag.name !== "param") continue;
    const match = /^\s*(?:\{[^}]*\}\s*)?\[?([\w$.]+)[^\s]*\s*(?:-\s+)?([\s\S]*)$/.exec(tag.text);
    if (match) out.set(match[1]!, match[2]!.trim());
  }
  return out;
}

function tagText(tags: { name: string; text: string }[], name: string): string | undefined {
  return tags.find((tag) => tag.name === name)?.text.trim() || undefined;
}

/** A type as the reader would write it: without the virtual module's namespace or `import()` qualifiers. */
const cleanType = (text: string) => text.replace(/\b__self\./g, "").replace(/\bimport\("[^"]*"\)\./g, "");

/** A type without `| undefined`, as the row's `?` already says it is optional. */
function withoutUndefined(text: string): string {
  const bare = text.replace(/ \| undefined$/, "");
  if (!bare.startsWith("(") || !bare.endsWith(")")) return bare;
  let depth = 0;
  for (let i = 0; i < bare.length; i++) {
    depth += bare[i] === "(" ? 1 : bare[i] === ")" ? -1 : 0;
    if (depth === 0 && i < bare.length - 1) return bare;
  }
  return bare.slice(1, -1);
}

/** Packages whose props stay in a function's table: TanStack's router options are flyck's own API. */
const INLINE_PACKAGES = /^@tanstack\//;

/**
 * Table rows of a type's props. Props declared in other packages are counted, not listed, except
 * TanStack's in the parameters of a function (`inlineTanStack`).
 */
function rowsFromEntries(
  entries: DocEntry[],
  inlineTanStack: boolean,
): { rows: ApiRow[]; inherited: Map<string, string[]> } {
  const rows: ApiRow[] = [];
  const inherited = new Map<string, string[]>();
  for (const entry of entries) {
    // `_`-prefixed props are private by convention, like TanStack's `_fromLocation`.
    if (entry.name.startsWith("_")) continue;
    const from = entry.tags.find((tag) => tag.name === "flyckDeclaredIn")?.text;
    if (from?.includes("/node_modules/") && !(inlineTanStack && INLINE_PACKAGES.test(packageOf(from)))) {
      const name = packageOf(from);
      inherited.set(name, [...(inherited.get(name) ?? []), entry.name]);
      continue;
    }
    const full = cleanType(entry.type);
    const bare = entry.required ? full : withoutUndefined(full);
    const short = bare.length <= 48 ? bare : cleanType(entry.simplifiedType);
    rows.push({
      name: entry.name,
      type: short,
      ...(full !== short ? { fullType: full } : {}),
      ...(entry.description.trim() ? { description: entry.description.trim() } : {}),
      ...((tagText(entry.tags, "default") ?? tagText(entry.tags, "defaultValue"))
        ? { default: tagText(entry.tags, "default") ?? tagText(entry.tags, "defaultValue") }
        : {}),
      ...(tagText(entry.tags, "returns") ? { returns: tagText(entry.tags, "returns") } : {}),
      required: entry.required,
      ...(entry.deprecated ? { deprecated: true } : {}),
    });
  }
  return { rows, inherited };
}

/** Records where each prop is declared, to keep props inherited from other packages out of the tables. */
function markDeclaration(entry: DocEntry, _type: unknown, symbol: { declarations: readonly { path: string }[] }) {
  const path = symbol.declarations[0]?.path;
  if (path !== undefined) entry.tags.push({ name: "flyckDeclaredIn", text: path });
}

interface EntryResult {
  items: ApiItem[];
  externals: ExternalItem[];
}

async function readEntry(
  project: Project,
  generator: ReturnType<typeof createGenerator>,
  entry: string,
): Promise<EntryResult> {
  const loaded = project.getSourceFile(entry);
  if (!loaded) throw new Error(`TypeScript could not load ${entry}`);
  const { project: tsProject, sourceFile } = loaded;
  const { checker } = tsProject;
  const moduleSymbol = checker.getSymbolAtLocation(sourceFile);
  const exported = moduleSymbol ? checker.getExportsOfModule(moduleSymbol) : [];
  const items: ApiItem[] = [];
  const externals: ExternalItem[] = [];
  const pending: { table: ApiTableData; expression: string }[] = [];

  for (const symbol_ of exported) {
    const name = symbol_.name;
    const symbol = (symbol_.flags & SymbolFlags.Alias!) !== 0 ? checker.getAliasedSymbol(symbol_) : symbol_;
    const declarations = symbol.declarations
      .map((handle) => handle.resolve(tsProject))
      .filter((node): node is TsNode => node !== undefined);
    const first = declarations[0];
    if (!first) {
      console.warn(`  ! ${name}: no declaration found; is its module resolved?`);
      continue;
    }
    const file = first.getSourceFile().fileName;
    const flags = symbol.flags;
    const isValue = (flags & SymbolFlags.Value!) !== 0;
    const type = isValue ? checker.getTypeOfSymbol(symbol) : checker.getDeclaredTypeOfSymbol(symbol);
    const signatures: readonly TsSignature[] = isValue ? checker.getSignaturesOfType(type, SignatureKind.Call) : [];
    const doc = checker.getDocumentationCommentOfSymbol(symbol).trim();
    const tags = checker
      .getJsDocTagsOfSymbol(symbol)
      .map((tag) => ({ name: tag.name, text: typeof tag.text === "string" ? tag.text : "" }));

    if (file.includes("/node_modules/")) {
      externals.push({
        name,
        from: packageOf(file),
        kind:
          (flags & SymbolFlags.Class!) !== 0
            ? "class"
            : signatures.length > 0
              ? "function"
              : (flags & SymbolFlags.Interface!) !== 0
                ? "interface"
                : isValue
                  ? "variable"
                  : "type",
        summary: firstSentence(doc),
      });
      continue;
    }

    let group: Group;
    let kind: string;
    if ((flags & SymbolFlags.Class!) !== 0) [group, kind] = ["Classes", "class"];
    else if (signatures.length > 0) {
      const returns = checker.typeToString(signatures[0]!.getReturnType());
      if (/^use[A-Z0-9]/.test(name)) [group, kind] = ["Hooks", "hook"];
      else if (/^[A-Z]/.test(name) && (/(ReactNode|Element)\b/.test(returns) || file.endsWith(".tsx")))
        [group, kind] = ["Components", "component"];
      else [group, kind] = ["Functions", "function"];
    } else if ((flags & SymbolFlags.Enum!) !== 0) [group, kind] = ["Constants", "enum"];
    else if (isValue) [group, kind] = ["Constants", (flags & SymbolFlags.Module!) !== 0 ? "namespace" : "const"];
    else if ((flags & SymbolFlags.Interface!) !== 0) [group, kind] = ["Types", "interface"];
    else [group, kind] = ["Types", "type"];

    const valueDeclarations = isValue
      ? declarations.filter((node) => !/^(InterfaceDeclaration|TypeAliasDeclaration)$/.test(SyntaxKind[node.kind]!))
      : declarations;
    const overloads = valueDeclarations.filter(
      (node) => SyntaxKind[node.kind] === "FunctionDeclaration" && !fields(node).body,
    );
    const shown = (overloads.length > 0 ? overloads : valueDeclarations.slice(0, 1)).slice(0, 4);
    const declaration = shown[0] ?? first;
    const signature = clip(shown.map((node) => declarationText(node, checker, name, type)).join("\n"));

    const tables: ApiTableData[] = [];
    if (signatures.length > 0 && group !== "Classes") {
      // The last overload, which `Parameters<>` reads too.
      const signature_ = signatures.at(-1)!;
      const location = signature_.declaration?.resolve(tsProject) ?? declaration;
      const params = signature_.getParameters();
      const docs = paramTags(tags);
      const rows: ApiRow[] = [];
      params.forEach((param, index) => {
        const paramType = checker.getTypeOfSymbolAtLocation(param, location);
        const node = param.valueDeclaration?.resolve(tsProject);
        const node_ = node ? fields(node) : undefined;
        const optional = Boolean(node_?.questionToken || node_?.initializer);
        const full = fullType(checker, paramType, location);
        const bare = optional ? withoutUndefined(full) : full;
        const short = bare.length <= 48 ? bare : cleanType(simpleType(paramType, checker, location, optional));
        const description = docs.get(param.name);
        const defaultValue = node_?.initializer?.getText();
        rows.push({
          name: `${node_?.dotDotDotToken ? "..." : ""}${param.name}`,
          type: short,
          ...(full !== short ? { fullType: full } : {}),
          ...(description ? { description } : {}),
          ...(defaultValue ? { default: defaultValue } : {}),
          required: !optional,
        });
        const named = /^(options|opts|props|config|init|settings)$/i.test(param.name);
        if (!node_?.dotDotDotToken && (params.length === 1 || named) && isExpandable(paramType, checker)) {
          const table: ApiTableData = {
            title: group === "Components" && params.length === 1 ? "Props" : `\`${param.name}\``,
            rows: [],
          };
          tables.push(table);
          const ref = name === "default" ? "__self.default" : `__self.${name}`;
          pending.push({ table, expression: `NonNullable<Parameters<typeof ${ref}>[${index}]>` });
        }
      });
      const onlyExpanded = params.length === 1 && tables.length === 1;
      if (rows.length > 0 && !onlyExpanded) tables.unshift({ title: "Parameters", rows });
    } else if (!isValue || (flags & SymbolFlags.Class!) !== 0) {
      const target = isValue ? checker.getDeclaredTypeOfSymbol(symbol) : type;
      if (
        (flags & (SymbolFlags.Interface! | SymbolFlags.Class!)) !== 0 ||
        (isExpandable(target, checker) && !ts.isUnionType(target))
      ) {
        const docs = await generator.generateDocumentation({ path: entry }, name, { transform: markDeclaration });
        const result = docs[0] ? rowsFromEntries(docs[0].entries, false) : { rows: [], inherited: new Map() };
        if (result.rows.length > 0 || result.inherited.size > 0)
          tables.push({ title: (flags & SymbolFlags.Class!) !== 0 ? "Members" : "Properties", ...result });
      }
    } else if (group === "Constants" && isExpandable(type, checker) && !ts.isUnionType(type)) {
      const docs = await generator.generateDocumentation({ path: entry }, name, { transform: markDeclaration });
      const result = docs[0] ? rowsFromEntries(docs[0].entries, false) : { rows: [], inherited: new Map() };
      if (result.rows.length > 0) tables.push({ title: "Members", ...result });
    }

    items.push({
      name,
      group,
      kind,
      doc,
      tags,
      signature,
      path: relative(repoRoot, file),
      line: lineOf(declaration.getSourceFile().text, declaration.getStart()),
      tables,
    });
  }

  if (pending.length > 0) {
    // A module next to the entry whose type aliases are the expanded parameters, read by the generator.
    const virtual = join(dirname(entry), "__flyck_api__.ts");
    const content = [
      `import type * as __self from "./${basename(entry).replace(/\.tsx?$/, "")}";`,
      ...pending.map(({ expression }, index) => `export type __FlyckApi${index} = ${expression};`),
    ].join("\n");
    for (const [index, { table }] of pending.entries()) {
      const docs = await generator.generateDocumentation({ path: virtual, content }, `__FlyckApi${index}`, {
        transform: markDeclaration,
      });
      Object.assign(table, docs[0] ? rowsFromEntries(docs[0].entries, true) : { rows: [] });
    }
  }
  return { items, externals };
}

// ---------------------------------------------------------------- writing pages

function firstSentence(text: string): string {
  const flat = text.replace(/\s*\n\s*/g, " ").trim();
  const match = /^[\s\S]*?[.!?](?=\s|$)/.exec(flat.split(/\s```/)[0] ?? "");
  return (match?.[0] ?? flat).trim();
}

/** GitHub's heading slugs, which Fumadocs gives the headings of a page. */
function createSlugger() {
  const seen = new Map<string, number>();
  return (text: string) => {
    const base = text
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\p{M}\s_-]/gu, "")
      .replace(/\s/g, "-");
    const count = seen.get(base);
    seen.set(base, (count ?? -1) + 1);
    return count === undefined ? base : `${base}-${count + 1}`;
  };
}

/**
 * Doc-comment Markdown made safe for MDX: `{`, `}` and `<` outside code are escaped, `{@link X}`
 * links to the export's section when it is on the page, and headings become plain text.
 */
function toMdx(text: string, anchors: Map<string, string>): string {
  const linked = text.replace(
    /\{@link(?:code|plain)?\s+([^}\s|]+)(?:[\s|]+([^}]*))?\}/g,
    (_match, target: string, label?: string) => {
      if (/^https?:/.test(target)) return `[${label?.trim() || target}](${target})`;
      const anchor = anchors.get(target.split(".")[0]!);
      const shown = `\`${label?.trim() || target}\``;
      return anchor ? `[${shown}](#${anchor})` : shown;
    },
  );
  return linked
    .split(/(^```[^\n]*\n[\s\S]*?^```$)/m)
    .map((part) =>
      part.startsWith("```")
        ? part
        : part
            .split(/(`+[^`]*?`+)/)
            .map((piece) =>
              piece.startsWith("`")
                ? piece
                : piece
                    .replace(/[{}<]/g, (c) => `\\${c}`)
                    .replace(/^(\s*)(#+\s)/gm, "$1\\$2")
                    .replace(/^(\s*)(import|export)\b/gm, "$1\\$2"),
            )
            .join(""),
    )
    .join("");
}

/** An `@example` as a fenced code block, if the author did not fence it. */
function exampleBlock(text: string): string {
  const trimmed = text.replace(/^\s*<caption>.*?<\/caption>\s*/, "").trim();
  if (trimmed.includes("```")) return trimmed;
  return `\`\`\`tsx\n${trimmed}\n\`\`\``;
}

function fence(code: string): string {
  return `\`\`\`ts\n${code}\n\`\`\``;
}

const jsx = (value: unknown) => JSON.stringify(value);

const source = (pkg: string) => {
  if (pkg === "lib") return "TypeScript's standard library";
  const product = tanstackProduct(pkg);
  return product ? `[${product.name}](${product.url}) (\`${pkg}\`)` : `\`${pkg}\``;
};

function renderTable(id: string, table: ApiTableData): string {
  const out: string[] = [];
  if (table.rows.length > 0) out.push(`<ApiTable id=${jsx(id)} title=${jsx(table.title)} rows={${jsx(table.rows)}} />`);
  if (table.inherited && table.inherited.size > 0) {
    const noun = table.title === "Members" ? "members" : "props";
    const lists = [...table.inherited].map(([pkg, names]) =>
      names.length <= 8
        ? `${names.map((name) => `\`${name}\``).join(", ")} from ${source(pkg)}`
        : `${names.length} ${noun} from ${source(pkg)}`,
    );
    const from = lists.length > 1 ? `${lists.slice(0, -1).join("; ")}; and ${lists.at(-1)}` : lists[0];
    const verb = table.title === "Members" || table.title === "Properties" ? "has" : "takes";
    out.push(table.rows.length > 0 ? `Also ${verb} ${from}.` : `**${table.title}:** ${from}.`);
  }
  return out.join("\n\n");
}

/** TanStack's product for a package, as its docs name it. */
function tanstackProduct(pkg: string): { name: string; url: string } | undefined {
  if (/^@tanstack\/(router-core|react-router|history|router-generator)$/.test(pkg))
    return { name: "TanStack Router", url: "https://tanstack.com/router" };
  if (/^@tanstack\/(react-)?store$/.test(pkg)) return { name: "TanStack Store", url: "https://tanstack.com/store" };
  if (pkg.startsWith("@tanstack/db") || pkg.endsWith("-db-collection"))
    return { name: "TanStack DB", url: "https://tanstack.com/db" };
  if (/^@tanstack\/(react-)?query/.test(pkg)) return { name: "TanStack Query", url: "https://tanstack.com/query" };
  if (/^@tanstack\/(react-)?form/.test(pkg)) return { name: "TanStack Form", url: "https://tanstack.com/form" };
  return undefined;
}

/**
 * The pages of TanStack Router's API reference (tanstack.com/router/latest/docs/framework/react/api/router),
 * by export name. Exports without a page of their own link to the reference's index.
 */
const ROUTER_API_PAGES: Record<string, string> = Object.fromEntries([
  ...[
    "createFileRoute",
    "createLazyFileRoute",
    "createRootRoute",
    "createRootRouteWithContext",
    "createRoute",
    "createLazyRoute",
    "createRouteMask",
    "createRouter",
    "defer",
    "getRouteApi",
    "isNotFound",
    "isRedirect",
    "lazyRouteComponent",
    "notFound",
    "redirect",
    "retainSearchParams",
    "stripSearchParams",
  ].map((name) => [name, `${name}Function`]),
  ...[
    "useAwaited",
    "useBlocker",
    "useChildMatches",
    "useLinkProps",
    "useLoaderData",
    "useLoaderDeps",
    "useLocation",
    "useMatch",
    "useMatchRoute",
    "useMatches",
    "useNavigate",
    "useParentMatches",
    "useParams",
    "useRouteContext",
    "useRouter",
    "useRouterState",
    "useSearch",
  ].map((name) => [name, `${name}Hook`]),
  ...[
    "ActiveLinkOptions",
    "AsyncRouteComponent",
    "LinkOptions",
    "LinkProps",
    "MatchRouteOptions",
    "NavigateOptions",
    "NotFoundError",
    "ParsedHistoryState",
    "ParsedLocation",
    "Redirect",
    "Register",
    "Route",
    "RouteApi",
    "RouteMask",
    "RouteMatch",
    "RouteOptions",
    "Router",
    "RouterEvents",
    "RouterOptions",
    "RouterState",
    "ToMaskOptions",
    "ToOptions",
    "UseMatchRouteOptions",
    "ViewTransitionOptions",
  ].map((name) => [name, `${name}Type`]),
  ["RegisteredRouter", "RegisterType"],
  ["useCanGoBack", "useCanGoBack"],
  ["linkOptions", "linkOptions"],
  ["HistoryState", "historyStateInterface"],
]);

function externalHref(item: ExternalItem): string {
  const category = {
    function: "functions",
    class: "classes",
    interface: "interfaces",
    type: "type-aliases",
    variable: "variables",
  }[item.kind];
  const product = tanstackProduct(item.from)?.name;
  if (product === "TanStack Router")
    return `https://tanstack.com/router/latest/docs/framework/react/api/router${ROUTER_API_PAGES[item.name] ? `/${ROUTER_API_PAGES[item.name]}` : ""}`;
  if (item.from === "@tanstack/store")
    return `https://tanstack.com/store/latest/docs/reference/${category}/${item.name}`;
  if (item.from === "@tanstack/react-store")
    return `https://tanstack.com/store/latest/docs/framework/react/reference/${category}/${item.name}`;
  if (product === "TanStack DB") return "https://tanstack.com/db/latest/docs/overview";
  return `https://www.npmjs.com/package/${item.from}`;
}

function renderPage(result: EntryResult): { body: string; undocumented: number } {
  const slug = createSlugger();
  const anchors = new Map<string, string>();
  const byGroup = new Map<Group, ApiItem[]>();
  for (const item of result.items.toSorted((a, b) => a.name.localeCompare(b.name))) {
    byGroup.set(item.group, [...(byGroup.get(item.group) ?? []), item]);
  }
  // Slugs in document order, so `{@link}` can point at sections below.
  const headingOrder: { item?: ApiItem; heading: string }[] = [];
  for (const group of GROUPS) {
    const items = byGroup.get(group);
    if (!items) continue;
    headingOrder.push({ heading: group });
    for (const item of items) headingOrder.push({ item, heading: item.name });
  }
  for (const { item, heading } of headingOrder) {
    const anchor = slug(heading);
    if (item) anchors.set(item.name, anchor);
  }

  const sections: string[] = [];
  for (const group of GROUPS) {
    const items = byGroup.get(group);
    if (!items) continue;
    sections.push(`## ${group}`);
    for (const item of items) {
      const anchor = anchors.get(item.name)!;
      const parts = [
        `### ${item.name}`,
        `<ApiMeta kind=${jsx(item.kind)} path=${jsx(item.path)} line={${item.line}} />`,
      ];
      const deprecated = item.tags.find((tag) => tag.name === "deprecated");
      if (deprecated)
        parts.push(
          `<Callout type="warn" title="Deprecated">${deprecated.text.trim() ? toMdx(deprecated.text.trim(), anchors) : "Avoid in new code."}</Callout>`,
        );
      if (item.doc) parts.push(toMdx(item.doc, anchors));
      parts.push(fence(item.signature));
      item.tables.forEach((table, index) => {
        const rendered = renderTable(
          `${anchor}-${index === 0 ? "" : `${index}-`}${table.title.replace(/\W/g, "").toLowerCase()}`,
          table,
        );
        if (rendered) parts.push(rendered);
      });
      const returns = tagText(item.tags, "returns");
      if (returns) parts.push(`**Returns:** ${toMdx(returns, anchors)}`);
      for (const tag of item.tags.filter((tag) => tag.name === "example" && tag.text.trim()))
        parts.push(`**Example**\n\n${exampleBlock(tag.text)}`);
      const see = item.tags.filter((tag) => tag.name === "see" && tag.text.trim());
      if (see.length > 0) parts.push(`**See also:** ${see.map((tag) => toMdx(tag.text.trim(), anchors)).join("; ")}`);
      sections.push(parts.join("\n\n"));
    }
  }

  if (result.externals.length > 0) {
    const externals = result.externals.toSorted((a, b) => a.name.localeCompare(b.name));
    const products = [...new Set(externals.map((item) => tanstackProduct(item.from)?.name ?? "other"))];
    const single = products.length === 1 && products[0] !== "other" ? products[0] : undefined;
    sections.push(`## ${single ? `Re-exported from ${single}` : "Re-exports"}`);
    const credits = [
      ...new Map(
        externals.flatMap((item) => {
          const product = tanstackProduct(item.from);
          return product ? [[product.name, `[${product.name}](${product.url})`] as const] : [];
        }),
      ).values(),
    ];
    sections.push(
      `${
        credits.length > 0
          ? `These exports are ${credits.join(" and ")}'s own, re-exported unchanged, so their docs are on TanStack's site. Flyck's router is built on TanStack Router; see [Routing](/docs/routing) for what Flyck adds.`
          : "These exports come unchanged from other packages; their docs are with those packages."
      }\n\n` +
        externals
          .map((item) => {
            const product = tanstackProduct(item.from)?.name;
            return `- [\`${item.name}\`](${externalHref(item)}) from ${product ? `${product} (\`${item.from}\`)` : `\`${item.from}\``}${item.summary ? `: ${toMdx(item.summary, anchors)}` : ""}`;
          })
          .join("\n"),
    );
  }

  const undocumented = result.items.filter((item) => !item.doc).toSorted((a, b) => a.name.localeCompare(b.name));
  if (undocumented.length > 0) {
    sections.push("## Undocumented");
    sections.push(
      `${undocumented.length === 1 ? "This export has" : `These ${undocumented.length} exports have`} no doc comment yet. ${undocumented.length === 1 ? "Its section shows" : "Their sections show"} the signature and types only.\n\n` +
        undocumented.map((item) => `- [\`${item.name}\`](#${anchors.get(item.name)})`).join("\n"),
    );
  }
  return { body: sections.join("\n\n"), undocumented: undocumented.length };
}

// ---------------------------------------------------------------- main

// The sidebar's grouping (the `---Group---` separators) is curated by hand in meta.json; keep it.
const metaPath = join(outDir, "meta.json");
const previousPages: string[] = existsSync(metaPath)
  ? ((JSON.parse(readFileSync(metaPath, "utf8")) as { pages?: string[] }).pages ?? [])
  : [];
rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

const pages: string[] = [];
const indexRows: string[] = [];
const testingPages: string[] = [];
const testingRows: string[] = [];
let totalExports = 0;
let totalUndocumented = 0;

for (const { folder, json: pkg } of workspacePackages) {
  const folderName = relative(packagesRoot, folder);
  const entries = Object.entries(pkg.exports ?? {}).filter(
    ([subpath]) =>
      !(pkg.name !== "flyck" ? SKIPPED_SUBPATHS.has(subpath) : subpath === "./package.json") &&
      !PRIVATE_SUBPATHS.has(subpath),
  );
  if (entries.length === 0) continue;
  const project = await createProject({ tsconfigPath: tsconfigFor(folder) });
  const generator = createGenerator({ project });
  try {
    for (const [subpath, target] of entries) {
      const testing = isTestingEntry(pkg.name, subpath);
      const types = typeof target === "string" ? target : (target.types ?? target.import);
      const entry = types ? sourceFor(folder, types) : undefined;
      if (!entry || !TS_FILE.test(entry)) continue;
      const importPath = subpath === "." ? pkg.name : `${pkg.name}/${subpath.slice(2)}`;
      const result = await readEntry(project, generator, entry);
      const mocks = result.items.filter((item) => /^mock[A-Z]/.test(item.name));
      if (!testing && mocks.length > 0)
        throw new Error(
          `${importPath} exports test doubles (${mocks.map((item) => item.name).join(", ")}) as public API.`,
        );
      const slug = slugFor(pkg.name, subpath);
      const { body, undocumented } = renderPage(result);
      const count = result.items.length + result.externals.length;
      totalExports += result.items.length;
      totalUndocumented += undocumented;
      console.log(
        `${importPath.padEnd(36)} ${String(result.items.length).padStart(4)} exports${result.externals.length ? `, ${result.externals.length} re-exported` : ""}${undocumented ? `, ${undocumented} undocumented` : ""}`,
      );
      (testing ? testingPages : pages).push(slug);
      (testing ? testingRows : indexRows).push(
        `| [\`${importPath}\`](/docs/reference/${slug}) | ${result.items.length} | ${result.externals.length} | ${undocumented} |`,
      );
      const entryPath = `packages/${folderName}/${relative(folder, entry)}`;
      writeFileSync(
        join(outDir, `${slug}.mdx`),
        `---
title: "${importPath}"
description: Exports of the ${importPath} entry point, generated from its source.
---

{/* Generated by apps/docs/scripts/gen-api.ts. Do not edit by hand. */}

Generated from [\`${entryPath}\`](https://github.com/ImRLopezAG/flyck/blob/main/${entryPath}) and the doc comments of what it exports.
${testing ? "\nThis is a testing utility for unit tests and harnesses. It is not part of the app's runtime API; don't import it from app code.\n" : ""}${count === 0 ? "\nThis entry point has no named exports. Importing it runs its module for its side effects (the app entry, or the devtools browser page).\n" : ""}
\`\`\`ts
import { /* ... */ } from "${importPath}";
\`\`\`
${body ? `\n${body}\n` : ""}`,
      );
    }
  } finally {
    project.close();
  }
}

writeFileSync(
  join(outDir, "index.mdx"),
  `---
title: API reference
description: Every public entry point of flyck and the @flyck packages, and what each exports.
---

{/* Generated by apps/docs/scripts/gen-api.ts. Do not edit by hand. */}

This reference is generated from the \`exports\` map of \`flyck\` and of each \`@flyck/*\` package, and from the TypeScript source each entry point exports. Each page has a section per export with its doc comment, signature and parameters, props or members. The build-only \`register\`, \`cli\` and \`entry\` subpaths of the packages are left out, and so is \`flyck/internal\`, which is not public API. For usage, follow the guide pages.

| Entry point | Exports | Re-exported | Undocumented |
| --- | --- | --- | --- |
${indexRows.join("\n")}

## Testing utilities

These entry points are for unit tests and harnesses only. Don't import them from app code.

| Entry point | Exports | Re-exported | Undocumented |
| --- | --- | --- | --- |
${testingRows.join("\n")}
`,
);
/** The previous order, without pages that are gone, then new pages before the testing utilities. */
function sidebarPages(): string[] {
  const current = new Set(["index", ...pages, ...testingPages]);
  const kept = previousPages.filter((entry) => entry.startsWith("---") || current.has(entry));
  const added = (list: string[]) => list.filter((slug) => !kept.includes(slug));
  const testing = kept.indexOf("---Testing utilities---");
  const head = testing === -1 ? kept : kept.slice(0, testing);
  const tail = testing === -1 ? ["---Testing utilities---"] : kept.slice(testing);
  const result = [...head, ...added(pages), ...tail, ...added(testingPages)];
  return result.includes("index") ? result : ["index", ...result];
}

writeFileSync(
  metaPath,
  `${JSON.stringify(
    {
      title: "API reference",
      description: "Every export, generated from the TypeScript source",
      icon: "Library",
      // Its own sidebar tab, like the Framework, UI and CLI sections.
      root: true,
      pages: sidebarPages(),
    },
    null,
    2,
  )}\n`,
);
console.log(
  `\nWrote ${pages.length + testingPages.length} reference pages to ${relative(process.cwd(), outDir)}.` +
    `\n${totalUndocumented} of ${totalExports} exports have no doc comment; each page lists its own under "Undocumented".`,
);
