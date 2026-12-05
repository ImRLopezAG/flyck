type Listener = (name: string, properties: Record<string, string>) => void;
const listeners = new Set<Listener>();
export function observePurchases(listener: Listener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
export function purchaseEvent(name: string, properties: Record<string, string>) {
  for (const listener of listeners) listener(name, properties);
}
