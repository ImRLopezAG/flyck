import { describe, expect, it } from "nitro-ui-harness";
import { createSourceTranslator, messageId } from "@flyck/i18n";
// An app loads Spanish plural and relative-time data with the es catalog chunk; load it here the same way.
import "virtual:flyck/i18n/catalog/es";

// Hermes `Intl` on the device, in the two locales the app ships (R126). Dates format in UTC so
// the result does not depend on the device's time zone.
const DAY = Date.UTC(2026, 11, 4, 15, 30);

describe("Hermes Intl", () => {
  it("picks plural categories in en and es", () => {
    const en = new Intl.PluralRules("en");
    const es = new Intl.PluralRules("es");
    expect([en.select(1), en.select(2), en.select(0)]).toEqual(["one", "other", "other"]);
    expect([es.select(1), es.select(2), es.select(0)]).toEqual(["one", "other", "other"]);
    expect(new Intl.PluralRules("en", { type: "ordinal" }).select(2)).toBe("two");
  });

  it("formats relative time in en and es", () => {
    expect(new Intl.RelativeTimeFormat("en", { numeric: "auto" }).format(-1, "day")).toBe("yesterday");
    expect(new Intl.RelativeTimeFormat("en").format(2, "day")).toBe("in 2 days");
    expect(new Intl.RelativeTimeFormat("es", { numeric: "auto" }).format(-1, "day")).toBe("ayer");
    expect(new Intl.RelativeTimeFormat("es").format(2, "day")).toBe("dentro de 2 días");
  });

  it("matches a regional locale and adds likely subtags", () => {
    // es-MX has no data of its own, so it resolves through Intl.Locale#maximize and the
    // likely-subtags table, which @flyck/i18n's bundler plugin packs and decodes on first use.
    expect(new Intl.PluralRules("es-MX").resolvedOptions().locale).toBe("es");
    const Locale = (Intl as unknown as { Locale: typeof Intl.Locale }).Locale;
    expect(new Locale("zh-TW").maximize().toString()).toBe("zh-Hant-TW");
    expect(new Locale("und-419").maximize().toString()).toBe("es-Latn-419");
    expect(new Locale("sr-Cyrl-RS").minimize().toString()).toBe("sr");
    expect(Intl.getCanonicalLocales("ru-SU")).toEqual(["ru-RU"]);
  });

  it("formats dates in en and es", () => {
    const options = { dateStyle: "long", timeZone: "UTC" } as const;
    expect(new Intl.DateTimeFormat("en", options).format(DAY)).toBe("December 4, 2026");
    expect(new Intl.DateTimeFormat("es", options).format(DAY)).toBe("4 de diciembre de 2026");
  });

  it("formats ICU plurals and dates through the translator", () => {
    const notes = "{count, plural, one {# note} other {# notes}}";
    const seen = "Seen {when, date, long}";
    const es = createSourceTranslator(
      "es",
      { sourceLocale: "en" },
      {
        [messageId({ message: notes })]: "{count, plural, one {# nota} other {# notas}}",
        [messageId({ message: seen })]: "Visto el {when, date, long}",
      },
    );
    expect(es(notes, { count: 1 })).toBe("1 nota");
    expect(es(notes, { count: 3 })).toBe("3 notas");
    expect(es(seen, { when: new Date(DAY) })).toContain("diciembre de 2026");
    const en = createSourceTranslator("en", { sourceLocale: "en" }, {});
    expect(en(notes, { count: 1 })).toBe("1 note");
  });
});
