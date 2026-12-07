/** Remove one generated marker block while preserving all app-owned XML. */
export function withoutManifestBlock(source: string, markers: { start: string; end: string }): [string, number] {
  const start = source.indexOf(markers.start);
  const end = start === -1 ? -1 : source.indexOf(markers.end, start);
  if (start === -1 || end === -1) return [source, -1];
  const from = source.lastIndexOf("\n", start) + 1;
  let to = end + markers.end.length;
  if (source[to] === "\r") to++;
  if (source[to] === "\n") to++;
  return [source.slice(0, from) + source.slice(to), from];
}
