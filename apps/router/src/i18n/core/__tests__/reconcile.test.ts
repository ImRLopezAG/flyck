import { encodeCatalog as serializeCatalog } from "../storage";
import { describe, expect, it } from "vite-plus/test";
import { ReconcileCollisionError, messageId, reconcileCatalogs, type ExtractedMessage } from "../../config";
import { parseSourceCatalog, parseTargetCatalog } from "../parse";

const locales = { sourceLocale: "en", targetLocale: "es" };

const run = (extracted: ExtractedMessage[], prior?: { source: string; target: string }) => {
  const result = reconcileCatalogs({
    ...locales,
    extracted,
    source: prior ? parseSourceCatalog(prior.source) : undefined,
    target: prior ? parseTargetCatalog(prior.target) : undefined,
  });

  return {
    ...result,
    text: {
      source: serializeCatalog(result.source),
      target: serializeCatalog(result.target),
    },
  };
};

const translate = (text: string, id: string, message: string) => {
  const existing = parseTargetCatalog(text);
  const target = { ...existing, messages: { ...existing.messages } };
  target.messages[id] = { ...target.messages[id]!, message };

  return serializeCatalog(target);
};

describe("catalog reconciliation", () => {
  it("adds English source and an empty Spanish target without translating", () => {
    const { source, target, report } = run([{ message: "Save", location: "a.tsx:1" }]);

    const id = messageId({ message: "Save" });
    expect(source.messages[id]).toMatchObject({
      message: "Save",
      state: "active",
    });
    expect(target.messages[id]).toEqual({
      message: "",
      source: "Save",
      locations: ["a.tsx:1"],
      obsolete: false,
      fuzzy: false,
    });
    expect(report.added).toEqual([id]);
  });

  it("keeps reviewed unchanged entries byte-identical across two runs", () => {
    const extracted = [{ message: "Save", location: "a.tsx:1" }];
    const first = run(extracted).text;
    const id = messageId({ message: "Save" });

    const prior = {
      source: first.source,
      target: translate(first.target, id, "Guardar"),
    };

    const second = run(extracted, prior);
    const third = run(extracted, second.text);
    expect(second.text).toEqual(prior);
    expect(third.text).toEqual(prior);
    expect(third.report).toEqual({
      added: [],
      changed: [],
      obsolete: [],
      restored: [],
    });
  });

  it("keeps Spanish text and marks fuzzy when stable-id source changes", () => {
    const first = run([{ message: "Open", id: "menu.open", location: "a:1" }]).text;

    const id = messageId({ message: "Open", id: "menu.open" });

    const prior = {
      source: first.source,
      target: translate(first.target, id, "Abrir"),
    };

    const next = run([{ message: "Open file", id: "menu.open", location: "a:1" }], prior);

    expect(next.source.messages[id]!.message).toBe("Open file");
    expect(next.target.messages[id]).toEqual({
      message: "Abrir",
      source: "Open file",
      locations: ["a:1"],
      obsolete: false,
      fuzzy: true,
    });
    expect(next.report.changed).toEqual([id]);
  });

  it("marks removed records obsolete and restores work when re-added identically", () => {
    const extracted = [{ message: "Save", location: "a.tsx:1" }];
    const first = run(extracted).text;
    const id = messageId({ message: "Save" });

    const prior = {
      source: first.source,
      target: translate(first.target, id, "Guardar"),
    };

    const removed = run([], prior);
    expect(removed.source.messages[id]!.state).toBe("obsolete");
    expect(removed.target.messages[id]).toMatchObject({
      message: "Guardar",
      obsolete: true,
    });
    expect(removed.report.obsolete).toEqual([id]);
    const back = run(extracted, removed.text);
    expect(back.text).toEqual(prior);
    expect(back.report.restored).toEqual([id]);
  });

  it("rejects conflicting messages with the same explicit id", () => {
    expect(() =>
      run([
        { message: "Open", id: "x", location: "a:1" },
        { message: "Close", id: "x", location: "b:1" },
      ]),
    ).toThrow(ReconcileCollisionError);
  });
});
