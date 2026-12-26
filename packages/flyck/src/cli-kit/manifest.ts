/** Remove one generated marker block while preserving all app-owned XML. */
export function withoutManifestBlock(source: string, markers: { start: string; end: string }): [string, number] {
  const start = source.indexOf(markers.start);
  const end = start === -1 ? -1 : source.indexOf(markers.end, start);
  if (start === -1 || end === -1) return [source, -1];
  const lineStart = source.lastIndexOf("\n", start) + 1;
  // Only a marker alone on its line takes the line with it; XML before it on that line is the app's.
  const ownLine = source.slice(lineStart, start).trim() === "";
  const from = ownLine ? lineStart : start;
  let to = end + markers.end.length;
  if (ownLine && source[to] === "\r") to++;
  if (ownLine && source[to] === "\n") to++;
  return [source.slice(0, from) + source.slice(to), from];
}
