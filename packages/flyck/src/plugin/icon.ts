/** The `icon` option of the flyck/plugin entry: the app icon `flyck setup` writes for both platforms. */
export interface IconOptions {
  /** A 1024×1024 opaque PNG. It fills every slot the platform keys below leave out. */
  image: string;
  ios?: {
    /** iOS 18 dark appearance: a 1024×1024 PNG on a transparent background. */
    dark?: string;
    /** iOS 18 tinted appearance: a 1024×1024 grayscale PNG on a transparent background. */
    tinted?: string;
  };
  android?: {
    /** The adaptive icon's foreground: a square PNG of at least 432 px. Defaults to `image`. */
    foreground?: string;
    /** A `#rrggbb` colour or a square PNG. Defaults to white. */
    background?: string;
    /** Android 13 themed icons: an alpha-only square PNG of at least 432 px. */
    monochrome?: string;
  };
}

const NAME = 'flyck/plugin option "icon"';
const HEX = /^#[0-9a-fA-F]{6}$/;

function record(value: unknown, path: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`${NAME}${path} must be an object.`);
  }
  return value as Record<string, unknown>;
}

function only(value: Record<string, unknown>, keys: readonly string[], path: string) {
  const unknown = Object.keys(value).find((key) => !keys.includes(key));
  if (unknown !== undefined) throw new Error(`Unknown ${NAME} key "${path}${unknown}".`);
}

/** A relative `.png` path; whether it stays inside the app root is checked when setup resolves it. */
export function pngPath(value: unknown, label: string): string {
  if (typeof value !== "string" || !/\.png$/i.test(value)) {
    throw new Error(`${label} must be a path to a .png file.`);
  }
  return value;
}

/** Validates the `icon` option's JSON from app.json. */
export function parseIcon(input: unknown): IconOptions {
  const value = record(input, "");
  only(value, ["image", "ios", "android"], "");
  const options: IconOptions = { image: pngPath(value.image, `${NAME}.image`) };
  if (value.ios !== undefined) {
    const ios = record(value.ios, ".ios");
    only(ios, ["dark", "tinted"], "ios.");
    options.ios = {};
    for (const key of ["dark", "tinted"] as const) {
      if (ios[key] !== undefined) options.ios[key] = pngPath(ios[key], `${NAME}.ios.${key}`);
    }
  }
  if (value.android !== undefined) {
    const android = record(value.android, ".android");
    only(android, ["foreground", "background", "monochrome"], "android.");
    options.android = {};
    for (const key of ["foreground", "monochrome"] as const) {
      if (android[key] !== undefined) options.android[key] = pngPath(android[key], `${NAME}.android.${key}`);
    }
    const background = android.background;
    if (background !== undefined) {
      if (typeof background !== "string" || (!HEX.test(background) && !/\.png$/i.test(background))) {
        throw new Error(`${NAME}.android.background must be a #rrggbb colour or a path to a .png file.`);
      }
      options.android.background = background;
    }
  }
  return options;
}
