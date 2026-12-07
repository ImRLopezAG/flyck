import { expect, it } from "vite-plus/test";
import { extensionRegistry } from "flyck/kit";
import { SplashVideo } from "./index";
import "./register";

it("hands flyck's splash its video player by name", () => {
  expect(extensionRegistry.service("splashVideo")).toBe(SplashVideo);
});
