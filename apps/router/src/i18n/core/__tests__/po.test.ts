import { expect, it } from "vite-plus/test";
import { decodeCatalog } from "../storage";

it("reads manual Spanish msgstr directly with readable English msgid and compact msgctxt", () => {
  const catalog = decodeCatalog(
    'msgid ""\nmsgstr "Language: es\\nContent-Type: text/plain; charset=utf-8\\n"\n\n#. Greeting\n#: src/a.tsx:1\nmsgctxt "QM7ITA"\nmsgid "Hello {name}"\nmsgstr "Hola {name}"\n',
    false,
  );

  expect(catalog.messages.QM7ITA).toMatchObject({
    message: "Hola {name}",
    source: "Hello {name}",
  });
});

import { encodeCatalog, sameCatalog } from "../storage";
import { reconcileCatalogs } from "../reconcile";
import { messageId } from "../identity";

const input = { sourceLocale: "en", targetLocale: "es" };

it("round trips multiline ICU, quotes, Unicode, descriptions and references", () => {
  const message = 'Hello "{name}"\n¡Bienvenido! {count, plural, one {# item} other {# items}}';

  const { source, target } = reconcileCatalogs({
    ...input,
    extracted: [
      {
        message,
        location: "src/a.tsx:4",
        description: "Welcome\nMultiline note",
      },
    ],
  });

  const id = messageId({ message }),
    encoded = encodeCatalog(source);

  expect(encoded).toContain("#. Welcome\n#. Multiline note");
  expect(encoded).toContain("#: src/a.tsx\n");
  expect(encoded).toContain("X-Message-Key: msgctxt");
  expect(encoded).toContain("X-Generator: nitro-router");
  expect(decodeCatalog(encoded, true).messages[id]).toMatchObject({
    ...source.messages[id]!,
    locations: ["src/a.tsx"],
  });
  expect(decodeCatalog(encodeCatalog(target), false).messages[id]!.message).toBe("");
  expect(sameCatalog(encoded, encoded.replace(/\n\n/g, "\n\n\n"))).toBe(true);
});

it("retains translations and standard fuzzy flags across explicit wording changes and obsolete restoration", () => {
  const extracted = [{ message: "Open", id: "open", location: "a:1" }],
    first = reconcileCatalogs({ ...input, extracted }),
    id = messageId(extracted[0]!);

  const target = {
    ...first.target,
    messages: {
      ...first.target.messages,
      [id]: { ...first.target.messages[id]!, message: "Abrir" },
    },
  };

  const changed = reconcileCatalogs({
    ...input,
    source: decodeCatalog(encodeCatalog(first.source), true),
    target: decodeCatalog(encodeCatalog(target), false),
    extracted: [{ ...extracted[0]!, message: "Open file" }],
  });

  expect(changed.target.messages[id]).toMatchObject({
    source: "Open file",
    message: "Abrir",
    fuzzy: true,
  });
  expect(encodeCatalog(changed.target)).toContain("#, fuzzy");
  const removed = reconcileCatalogs({ ...input, ...changed, extracted: [] });
  expect(encodeCatalog(removed.target)).toContain('#~ msgstr "Abrir"');

  const restored = reconcileCatalogs({
    ...input,
    source: decodeCatalog(encodeCatalog(removed.source), true),
    target: decodeCatalog(encodeCatalog(removed.target), false),
    extracted: [{ ...extracted[0]!, message: "Open file" }],
  });

  expect(restored.target.messages[id]).toMatchObject({
    message: "Abrir",
    obsolete: false,
    fuzzy: true,
  });
  const reviewed = encodeCatalog(restored.target).replace("#, fuzzy\n", "");
  expect(decodeCatalog(reviewed, false).messages[id]!.fuzzy).toBe(false);
});

it.each(["__proto__", "constructor", "prototype"])("rejects reserved msgctxt %s", (id) => {
  expect(() =>
    decodeCatalog(`msgid ""\nmsgstr "Language: es\\n"\n\nmsgctxt "${id}"\nmsgid "Bad"\nmsgstr "Mal"\n`, false),
  ).toThrow(/Reserved catalog ID/);
});

it("rejects conflicting readable sources claiming one compact context", () => {
  expect(() =>
    decodeCatalog(
      'msgid ""\nmsgstr "Language: es\\n"\n\nmsgctxt "abcdef"\nmsgid "One"\nmsgstr "Uno"\n\nmsgctxt "abcdef"\nmsgid "Two"\nmsgstr "Dos"\n',
      false,
    ),
  ).toThrow(/collision/);
});

it("rejects legacy JSON without attempting migration", () => {
  expect(() => decodeCatalog('{"format":"accord-i18n/source","version":1,"messages":{}}', true)).toThrow(/Invalid PO/);
});

it.each(["constructor", "toString", "__proto__", "Save"])(
  "round trips valid English literal %s with strict parser validation",
  (message) => {
    const { source } = reconcileCatalogs({
      ...input,
      extracted: [{ message, location: "a:1" }],
    });

    expect(decodeCatalog(encodeCatalog(source), true).messages[messageId({ message })]?.message).toBe(message);
  },
);

it.each([false, true])("rejects duplicate PO entries (obsolete=%s)", (obsolete) => {
  const entry = ['msgctxt "abcdef"', 'msgid "Save"', 'msgstr "Guardar"']
    .map((line) => (obsolete ? `#~ ${line}` : line))
    .join("\n");

  expect(() => decodeCatalog(`msgid ""\nmsgstr "Language: es\\n"\n\n${entry}\n\n${entry}\n`, false)).toThrow(
    /Duplicate msgid/,
  );
});

it.each([false, true])(
  "keeps formerly colliding explicit IDs separate after PO roundtrip (obsolete=%s)",
  (obsolete) => {
    const firstId = "review-key-9128",
      secondId = "review-key-100627";

    let first = reconcileCatalogs({
      ...input,
      extracted: [{ message: "Open", id: firstId, location: "a:1" }],
    });

    const id = messageId({ message: "Open", id: firstId });
    first.target.messages[id] = {
      ...first.target.messages[id]!,
      message: "Abrir la puerta",
    };

    if (obsolete) first = reconcileCatalogs({ ...input, ...first, extracted: [] });

    const next = reconcileCatalogs({
      ...input,
      source: decodeCatalog(encodeCatalog(first.source), true),
      target: decodeCatalog(encodeCatalog(first.target), false),
      extracted: [{ message: "Open", id: secondId, location: "b:1" }],
    });

    const nextId = messageId({ message: "Open", id: secondId });
    expect(nextId).not.toBe(id);
    expect(next.target.messages[nextId]!.message).toBe("");
    expect(next.target.messages[id]!.message).toBe("Abrir la puerta");
    expect(next.target.messages[id]!.obsolete).toBe(true);
  },
);
