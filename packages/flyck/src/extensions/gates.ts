import type { ExtensionGate } from "./define";

const phaseOrder = { pre: 0, route: 1, post: 2, final: 3 };
export function orderedGates(gates: readonly ExtensionGate[]): ExtensionGate[] {
  return [...gates].sort((left, right) => phaseOrder[left.phase] - phaseOrder[right.phase]);
}
