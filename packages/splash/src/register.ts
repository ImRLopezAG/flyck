import { defineExtension } from "flyck/kit";
import { SplashVideo } from "./index";

// flyck's splash reads the intro's video player by name, so it never imports this package; an app
// without it keeps the static splash.
defineExtension({ name: "@flyck/splash", services: { splashVideo: SplashVideo } });
