import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vite-plus/test";
import { renderedNativeViews } from "../../test/stubs/nitro-ui-renderer";
import { createFocusChain } from "./focusChain";
import { ScrollView, TextField } from "./index";

const field = (focusable = true) => ({ focus: vi.fn(() => focusable) });

describe("focus chain", () => {
  it("moves focus to the next field in the order the fields mounted", () => {
    const chain = createFocusChain();
    const [name, email, phone] = [field(), field(), field()];
    chain.register(name);
    chain.register(email);
    chain.register(phone);
    expect(chain.next(name)).toBe(true);
    expect(email.focus).toHaveBeenCalledTimes(1);
    expect(chain.next(email)).toBe(true);
    expect(phone.focus).toHaveBeenCalledTimes(1);
    expect(chain.next(phone)).toBe(false);
  });

  it("skips a field that cannot take focus, and forgets a field that unmounts", () => {
    const chain = createFocusChain();
    const [name, disabled, email, gone] = [field(), field(false), field(), field()];
    chain.register(name);
    chain.register(disabled);
    const forget = chain.register(gone);
    chain.register(email);
    forget();
    expect(chain.next(name)).toBe(true);
    expect(disabled.focus).toHaveBeenCalledTimes(1);
    expect(gone.focus).not.toHaveBeenCalled();
    expect(email.focus).toHaveBeenCalledTimes(1);
  });

  it("TextField passes its return key to the native field", () => {
    renderedNativeViews.length = 0;
    renderToString(<TextField value="" returnKeyType="next" />);
    expect(renderedNativeViews.at(-1)!.props).toMatchObject({ returnKeyType: "next" });
    renderedNativeViews.length = 0;
    renderToString(<TextField value="" />);
    expect(renderedNativeViews.at(-1)!.props).toMatchObject({ returnKeyType: "default" });
  });

  it("TextField still hands the native field to a ref the app passes", () => {
    renderedNativeViews.length = 0;
    const objectRef = { current: null as unknown };
    const callbackRef = vi.fn();
    renderToString(<TextField value="" {...({ ref: objectRef } as object)} />);
    const attach = renderedNativeViews.at(-1)!.props.ref as (value: unknown) => void;
    const native = { focus: () => true };
    attach(native);
    expect(objectRef.current).toBe(native);
    renderedNativeViews.length = 0;
    renderToString(<TextField value="" {...({ ref: callbackRef } as object)} />);
    (renderedNativeViews.at(-1)!.props.ref as (value: unknown) => void)(native);
    expect(callbackRef).toHaveBeenCalledWith(native);
  });
});

describe("ScrollView", () => {
  it("leaves the keyboard alone on drag by default, and takes an explicit dismiss mode", () => {
    expect(renderToString(<ScrollView />)).toContain('keyboardDismissMode="none"');
    expect(renderToString(<ScrollView keyboardDismissMode="interactive" />)).toContain(
      'keyboardDismissMode="interactive"',
    );
  });
});
