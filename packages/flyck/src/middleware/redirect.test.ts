import { describe, expect, it } from "vite-plus/test";
import { PRESENTATION_STATE, REDIRECT_STATE } from "../history/outletHistory";
import { redirect } from "./redirect";

const stateOf = (thrown: unknown) => (thrown as { options: { state?: unknown } }).options.state;

describe("redirect state", () => {
  it("without state, carries only the redirect tag", () => {
    expect(stateOf(redirect({ to: "/login" } as never))).toEqual({ [REDIRECT_STATE]: true });
  });

  it("merges a state object under the redirect and modal tags", () => {
    const state = stateOf(redirect({ to: "/login", presentation: "modal", state: { from: "/notes" } } as never));
    expect(state).toEqual({ from: "/notes", [REDIRECT_STATE]: true, [PRESENTATION_STATE]: "modal" });
  });

  it("a state function's result is merged with the tags, and the tags win", () => {
    const state = stateOf(
      redirect({
        to: "/login",
        state: (previous: object) => ({ ...previous, [REDIRECT_STATE]: false, n: 1 }),
      } as never),
    ) as (previous: object) => object;
    expect(state({ kept: true })).toEqual({ kept: true, n: 1, [REDIRECT_STATE]: true });
  });

  it("state: true carries only the tags", () => {
    expect(stateOf(redirect({ to: "/login", state: true } as never))).toEqual({ [REDIRECT_STATE]: true });
  });
});
