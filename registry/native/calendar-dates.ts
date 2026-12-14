// Work in local civil days. Adding 86,400,000 ms skips or repeats dates across DST.
function localDay(month: Date, offset: number, day: number) {
  const result = new Date(month);
  result.setDate(1);
  result.setMonth(result.getMonth() + offset, day);
  result.setHours(0, 0, 0, 0);
  return result;
}

export function startOfMonth(month: Date, offset = 0) {
  return localDay(month, offset, 1);
}

export function sameDay(a: Date, b: Date | undefined) {
  return (
    b !== undefined &&
    a.getDate() === b.getDate() &&
    a.getMonth() === b.getMonth() &&
    a.getFullYear() === b.getFullYear()
  );
}

export function monthWeeks(month: Date, weekStartsOn: number) {
  const leading = (startOfMonth(month).getDay() - weekStartsOn + 7) % 7;
  const count = Math.ceil((leading + localDay(month, 1, 0).getDate()) / 7);
  return Array.from({ length: count }, (_, week) =>
    Array.from({ length: 7 }, (_, day) => localDay(month, 0, 1 - leading + week * 7 + day)),
  );
}
