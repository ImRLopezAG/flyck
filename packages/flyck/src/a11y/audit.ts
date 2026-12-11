import { Platform } from "nitro-ui-core";
import { useEffect, useId } from "react";

/** Defined by the bundler: true in development, false in release builds. */
declare const __DEV__: boolean;

/** The smallest touch target a platform's guidelines allow: 44 points on iOS, 48dp on Android. */
export function tapTargetMinimum(os: string): number {
  return os === "android" ? 48 : 44;
}

/** The smallest touch target this platform's guidelines allow. */
export const TAP_TARGET_MINIMUM = tapTargetMinimum(Platform.OS);

/** What the audit keeps of a control. */
export interface AuditedControl {
  kind: string;
  /** The text read to accessibility; none, or blank, is a missing label. */
  label: string | undefined;
  /** The width and height the control's layout declares, in points, when it declares them. */
  width?: number | undefined;
  height?: number | undefined;
}

/** A problem the devtools accessibility panel lists. */
export interface AccessibilityIssue {
  id: string;
  kind: string;
  issue: "missing-label" | "small-target";
  width?: number;
  height?: number;
}

const controls = new Map<string, AuditedControl>();
const listeners = new Set<() => void>();

const notify = () => {
  for (const listener of listeners) listener();
};

/** Records a mounted control; the returned function forgets it. */
export function recordControl(id: string, control: AuditedControl): () => void {
  controls.set(id, control);
  notify();
  return () => {
    if (controls.get(id) === control) controls.delete(id);
    notify();
  };
}

/** Forgets every recorded control; for tests. */
export function resetAudit(): void {
  controls.clear();
}

/** Calls `onChange` when a control is recorded or forgotten. */
export function subscribeAudit(onChange: () => void): () => void {
  listeners.add(onChange);
  return () => void listeners.delete(onChange);
}

/** The labels missing and the declared tap targets under the platform minimum among the mounted controls. */
export function auditIssues(): AccessibilityIssue[] {
  const issues: AccessibilityIssue[] = [];
  for (const [id, control] of controls) {
    if (control.label === undefined || control.label.trim() === "") {
      issues.push({ id, kind: control.kind, issue: "missing-label" });
    }
    const { width, height } = control;
    const small =
      (width !== undefined && width < TAP_TARGET_MINIMUM) || (height !== undefined && height < TAP_TARGET_MINIMUM);
    if (small) {
      issues.push({
        id,
        kind: control.kind,
        issue: "small-target",
        ...(width === undefined ? {} : { width }),
        ...(height === undefined ? {} : { height }),
      });
    }
  }
  return issues;
}

type Layout = { width?: unknown; height?: unknown } | undefined;

const points = (value: unknown) => (typeof value === "number" ? value : undefined);

/**
 * Lets the devtools accessibility panel check a control while it is mounted. It does nothing in
 * release builds, so the control costs nothing there.
 */
export function useAuditedControl(kind: string, label: string | undefined, layout: Layout): void {
  const id = useId();
  const width = points(layout?.width);
  const height = points(layout?.height);
  useEffect(() => {
    if (typeof __DEV__ === "undefined" || !__DEV__) return;
    return recordControl(id, { kind, label, width, height });
  }, [id, kind, label, width, height]);
}
