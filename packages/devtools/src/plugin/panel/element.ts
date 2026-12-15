export function element<K extends keyof HTMLElementTagNameMap>(tag: K, text?: string, style?: string) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (style !== undefined) node.style.cssText = style;
  return node;
}

// Snapshots arrive as fresh objects even when only another panel changed.
// Keep focus and scroll position by leaving unchanged controls in place.
export function whenChanged<T>(read: () => T, draw: (el: HTMLElement, value: T) => void) {
  const previous = new WeakMap<HTMLElement, string>();
  return (el: HTMLElement) => {
    const value = read();
    const key = JSON.stringify(value) ?? "";
    if (previous.get(el) === key) return;
    draw(el, value);
    previous.set(el, key);
  };
}
