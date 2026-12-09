import { describe, expect, it } from "vite-plus/test";
import { compareMessages, validateCatalogs } from "../icu";

const codes = (source: string, target: string) => compareMessages("msg_1", source, target).map((issue) => issue.code);

describe("ICU validation", () => {
  it("fails a Spanish plural missing other and names the id", () => {
    const issues = compareMessages(
      "msg_1",
      "{count, plural, one {# file} other {# files}}",
      "{count, plural, one {# archivo}}",
    );

    expect(issues).toHaveLength(1);
    expect(issues[0]!.id).toBe("msg_1");
    expect(issues[0]!.code).toBe("invalid-target");
    expect(issues[0]!.message).toContain("msg_1");
  });

  it("allows locale-specific plural categories", () => {
    expect(
      codes("{n, plural, one {# day} other {# days}}", "{n, plural, one {# día} many {# días} other {# días}}"),
    ).toEqual([]);
  });

  it("rejects argument name mismatches", () => {
    expect(codes("Hi {name}", "Hola {nombre}")).toEqual(["missing-argument", "extra-argument"]);
  });

  it("lets a plain argument become a number, plural, selectordinal or select, but not a date, time or tag", () => {
    expect(codes("{n} items", "{n, number} items")).toEqual([]);
    expect(codes("{n} items", "{n, plural, other {# items}}")).toEqual([]);
    expect(codes("{n} items", "{n, selectordinal, other {#.}}")).toEqual([]);
    expect(codes("{n} items", "{n, select, other {x}}")).toEqual([]);
    expect(codes("{n} items", "{n, date}")).toEqual(["argument-role"]);
    expect(codes("{n} items", "{n, time}")).toEqual(["argument-role"]);
    expect(codes("{n} items", "<n>x</n>")).toEqual(["argument-role"]);
  });

  it("accepts a role that formats the same kind of value", () => {
    expect(codes("{count, plural, one {# file} other {# files}}", "{count} ファイル")).toEqual([]);
    expect(codes("{count, plural, one {# file} other {# files}}", "{count, number} ファイル")).toEqual([]);
    expect(codes("{n} items", "{n, number} elementos")).toEqual([]);
    expect(codes("{when, date} at {when, time}", "{when, time}")).toEqual([]);
  });

  it("rejects a role that formats another kind of value", () => {
    expect(codes("{count, plural, other {# files}}", "{count, date}")).toEqual(["argument-role"]);
    expect(codes("{kind, select, a {A} other {B}}", "{kind, plural, other {#}}")).toEqual(["argument-role"]);
    expect(codes("<b>Hi</b>", "{b}")).toEqual(["argument-role"]);
  });

  it("validates whole catalogs, skipping missing and obsolete targets", () => {
    const source = {
      locale: "en",
      messages: {
        a: { message: "Hi {name}", locations: [], state: "active" },
        b: { message: "Bye", locations: [], state: "active" },
        d: { message: "{n, plural, one {#}}", locations: [], state: "active" },
        c: { message: "Old {x}", locations: [], state: "obsolete" },
      },
    } as const;

    const target = {
      locale: "es",
      messages: {
        a: {
          message: "Hola {nombre}",
          source: "Hi {name}",
          locations: [],
          obsolete: false,
          fuzzy: false,
        },
        b: {
          message: "",
          source: "Bye",
          locations: [],
          obsolete: false,
          fuzzy: false,
        },
        d: {
          message: "",
          source: "Bye",
          locations: [],
          obsolete: false,
          fuzzy: false,
        },
        c: {
          message: "Viejo",
          source: "Old {x}",
          locations: [],
          obsolete: true,
          fuzzy: false,
        },
      },
    } as const;

    expect(validateCatalogs(source, target).map((issue) => [issue.id, issue.code])).toEqual([
      ["a", "missing-argument"],
      ["a", "extra-argument"],
      ["d", "invalid-source"],
    ]);
  });
});
