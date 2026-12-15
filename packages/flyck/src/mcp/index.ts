/**
 * `flyck/mcp`: Flyck's local, read-only agent tools. `serveStdio` runs the Model Context Protocol
 * server that `flyck ai mcp` starts; `Project` and the docs helpers are the same tools as plain
 * functions.
 */
export {
  ErrorCode,
  FlyckMcpServer,
  MAX_MESSAGE_BYTES,
  PROTOCOL_VERSIONS,
  SERVER_NAME,
  serveStdio,
  type Response,
  type ServerOptions,
  type StdioOptions,
} from "./server";
export {
  Project,
  renderContext,
  type ConventionInfo,
  type DependencyInfo,
  type Diagnostic,
  type ProjectInfo,
  type RouteInfo,
  type RouteScan,
} from "./project";
export { loadDocs, normalizeSlug, pageUrl, readDoc, searchDocs, type PageRead, type SearchHit } from "./docs";
export type { DocsBundle, DocsPage } from "./docs-source";
