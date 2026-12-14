export type TableSort = { id: string; desc: boolean };

export function nextSort(current: TableSort | undefined, id: string) {
  if (current?.id !== id) return { id, desc: false };
  return current.desc ? undefined : { id, desc: true };
}

export function sortedRows<T>(
  data: readonly T[],
  columns: readonly { id: string; compare?: (a: T, b: T) => number }[],
  sorting?: TableSort,
): readonly T[] {
  if (!sorting) return data;
  const compare = columns.find((column) => column.id === sorting.id)?.compare;
  if (!compare) return data;
  return [...data].sort((a, b) => (sorting.desc ? compare(b, a) : compare(a, b)));
}
