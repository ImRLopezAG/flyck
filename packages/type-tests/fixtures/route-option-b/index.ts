import type {} from "@tanstack/router-core";
declare module "@tanstack/router-core" {
  interface UpdatableRouteOptionsExtensions {
    fixtureRouteOption?: number;
  }
}
