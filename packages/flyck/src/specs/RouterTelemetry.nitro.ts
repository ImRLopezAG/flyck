import { Android, iOS, type HybridObject } from "nitro-core";
export * from "#nitro/RouterTelemetry";
@Android({ language: "kotlin", implementation: { className: "HybridRouterTelemetry" } })
@iOS({ language: "swift", implementation: { className: "HybridRouterTelemetry" } })
export declare class RouterTelemetry extends HybridObject {
  public constructor();
  /** Persists the launch-time native consent mirror; revocation discards native reports. */
  setConsent(consent: boolean): void;
  /** Unix milliseconds, from the OS process start through the next committed display frame. */
  firstDraw(callback: (firstDraw: number, processStart: number) => void): void;
  captureEnvelope(envelope: string): void;
  addBreadcrumb(breadcrumb: string): void;
  observeConnectivity(callback: (online: boolean) => void): void;
}
