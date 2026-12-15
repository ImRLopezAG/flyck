import { strict as assert } from "node:assert";
import { test } from "vite-plus/test";
import { findEvidence, summarize } from "../src/lib/answers";

const page = {
  title: "Root route",
  url: "/docs/routing/root-route",
  markdown: "# Root route\n\nURL: https://example.org\n\n<Status />\n\nRender an Outlet inside the root route.",
};

test("uses the best passage and cites the generated path", () => {
  const results = findEvidence("How do I use an Outlet?", [
    { ...page, title: "Other", url: "/docs/other", markdown: "Unrelated text" },
    page,
  ]);
  assert.deepEqual(results, [{ title: page.title, url: page.url, excerpt: "Render an Outlet inside the root route." }]);
  for (const question of ["", "how do I", "teleport", "root nonexistent nonsense", "<script>alert(1)</script>"]) {
    assert.deepEqual(findEvidence(question, [page]), []);
  }
});

test("finds CLI commands even when their names are common verbs", () => {
  const add = { title: "flyck add", url: "/docs/cli/add", markdown: "Install a feature package." };
  assert.equal(findEvidence("flyck add", [page, add])[0]?.url, add.url);
});

test("hostile Markdown cannot select a citation destination", () => {
  const markdown = "Outlet [spoof](javascript:alert(1)) <img src=x onerror=alert(1)>";
  const urls = ["javascript:alert(1)", "//evil.test", "/docs/../evil", "/docs/%2e%2e", "/docs/\\evil", page.url];
  const results = findEvidence(
    "Outlet",
    urls.map((url) => ({ ...page, markdown, url })),
  );
  assert.deepEqual(
    results.map((item) => item.url),
    [page.url],
  );
});

test("provider only receives explicit evidence and question and cannot replace citations", async () => {
  const evidence = findEvidence("Outlet", [page]);
  const original = globalThis.fetch;
  let requests = 0;
  try {
    globalThis.fetch = (async (url, options) => {
      requests++;
      assert.ok(url instanceof URL);
      assert.equal(url.href, "https://example.org/chat");
      assert.equal(options?.credentials, "omit");
      assert.equal(options?.redirect, "error");
      assert.equal(options?.referrerPolicy, "no-referrer");
      assert.ok(typeof options?.body === "string");
      const body = JSON.parse(options.body);
      assert.deepEqual(JSON.parse(body.messages[1].content), { question: "Outlet", evidence });
      return Response.json({ choices: [{ message: { content: "<script>evil()</script>" } }], sources: ["//evil"] });
    }) as typeof fetch;
    for (const url of ["javascript:alert(1)", "http://example.org", "https://key@example.org"]) {
      await assert.rejects(summarize(url, "test", "", "Outlet", evidence));
    }
    await assert.rejects(summarize("https://example.org", "test", "", "Outlet", []));
    assert.equal(requests, 0);
    assert.equal(
      await summarize("https://example.org/chat", "test", "", "Outlet", evidence),
      "<script>evil()</script>",
    );
    assert.equal(requests, 1);
    assert.equal(evidence[0]?.url, page.url);
  } finally {
    globalThis.fetch = original;
  }
});

test("answers, titles and excerpts render as inert text", async () => {
  const { createElement } = await import("react");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const { Answer } = await import("../src/components/ask-docs");
  const hostile = '<script>alert(1)</script><a href="javascript:evil()">click</a>';
  const html = renderToStaticMarkup(
    createElement(Answer, {
      answer: hostile,
      evidence: [{ title: hostile, url: page.url, excerpt: hostile }],
    }),
  );
  assert.equal(html.match(/&lt;script&gt;/g)?.length, 3);
  assert.equal(html.match(/<a /g)?.length, 1);
  assert.ok(html.includes('href="/docs/routing/root-route"'));
});
