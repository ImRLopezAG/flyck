import { useRef, useState } from "react";
import { findEvidence, summarize, type Evidence } from "../lib/answers";

const field = "rounded-md border bg-fd-background px-3 py-2 min-w-0";
const button = "rounded-md bg-fd-primary px-3 py-2 text-fd-primary-foreground disabled:opacity-50";

export function AskDocs() {
  const question = useRef<HTMLInputElement>(null);
  const apiKey = useRef<HTMLInputElement>(null);
  const [result, setResult] = useState<{ question: string; evidence: Evidence[] }>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [answer, setAnswer] = useState("");

  async function ask(question: string) {
    setBusy(true);
    setResult(undefined);
    setAnswer("");
    setMessage("Searching Flyck docs…");
    try {
      const response = await fetch("/api/answers.json");
      if (!response.ok) throw new Error();
      const evidence = findEvidence(question, await response.json());
      setResult({ question, evidence });
      setMessage(
        evidence.length ? "Matching passages" : "No supporting passages found. Try a specific API or route name.",
      );
    } catch {
      setMessage("Could not load the docs. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function send(data: FormData) {
    if (!result || busy) return;
    setBusy(true);
    setAnswer("");
    setMessage("Waiting for provider…");
    try {
      const endpoint = data.get("endpoint");
      const model = data.get("model");
      const key = data.get("key");
      if (typeof endpoint !== "string" || typeof model !== "string" || typeof key !== "string") throw new Error();
      setAnswer(await summarize(endpoint, model, key, result.question, result.evidence));
      setMessage("Provider answer · Verify against the passages below.");
    } catch {
      setMessage("Could not get an answer. Check the HTTPS endpoint, browser access, model and credentials.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className="not-prose rounded-lg border p-4 text-sm">
      <summary className="cursor-pointer font-medium">Ask the Flyck docs</summary>
      <p className="my-3 text-fd-muted-foreground">
        Search runs in your browser. Your question stays here unless you choose to send it.
      </p>
      <form
        method="dialog"
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (question.current) void ask(question.current.value);
        }}
      >
        <input
          className={field + " flex-1"}
          aria-label="Question"
          ref={question}
          required
          maxLength={500}
          placeholder="How do I create a route?"
          disabled={busy}
        />
        <button className={button} disabled={busy}>
          Ask locally
        </button>
      </form>
      <p role="status" className="mt-3">
        {message}
      </p>
      {result && <Answer answer={answer} evidence={result.evidence} />}
      {!!result?.evidence.length && (
        <details className="mt-4">
          <summary className="cursor-pointer">Optional provider summary</summary>
          <form
            method="dialog"
            autoComplete="off"
            className="mt-3 grid gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              void send(new FormData(event.currentTarget));
            }}
          >
            <p>
              Sending shares the question below, the passages above with titles and paths, model and optional key
              directly with your chosen OpenAI-compatible service. Use a trusted endpoint that allows browser requests.
              This site does not save your key.
            </p>
            <strong className="break-words">{result.question}</strong>
            <input
              className={field}
              name="endpoint"
              onChange={() => {
                if (apiKey.current) apiKey.current.value = "";
              }}
              type="url"
              required
              aria-label="HTTPS chat completions endpoint"
              placeholder="https://provider.example/v1/chat/completions"
            />
            <input className={field} name="model" required aria-label="Model" placeholder="Model" />
            <input
              className={field}
              ref={apiKey}
              name="key"
              type="password"
              aria-label="Optional API key"
              placeholder="API key (optional)"
            />
            <button disabled={busy} className={button}>
              Send question and passages to provider
            </button>
          </form>
        </details>
      )}
    </details>
  );
}

export function Answer({ answer, evidence }: { answer: string; evidence: Evidence[] }) {
  return (
    <>
      {answer && <p className="my-3 whitespace-pre-wrap break-words">{answer}</p>}
      {evidence.map((item) => (
        <blockquote key={item.url} className="my-3 border-s-2 ps-3">
          <a className="font-medium underline" href={item.url}>
            {item.title}
          </a>
          <p className="whitespace-pre-wrap break-words">{item.excerpt}</p>
        </blockquote>
      ))}
    </>
  );
}
