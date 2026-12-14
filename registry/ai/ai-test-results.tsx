import { useMemo, useState } from "react";
import { List } from "@flyck/ui";
import { Copy } from "./ai-common";
import { CodeBlock } from "./ai-code-block";
import { Button } from "./button";
import { Stack } from "./layout";

export interface TestResult {
  id: string;
  suite: string;
  name: string;
  status: "passed" | "failed" | "skipped";
  diagnostic?: string;
}

type Row = { suite: string; id: string; test?: TestResult };

function groupedRows(results: readonly TestResult[], failuresOnly: boolean) {
  let failures = 0;
  const groups = new Map<string, TestResult[]>();
  for (const result of results) {
    if (result.status === "failed") failures++;
    if (failuresOnly && result.status !== "failed") continue;
    const group = groups.get(result.suite) ?? [];
    group.push(result);
    groups.set(result.suite, group);
  }
  const rows: Row[] = [];
  for (const [suite, tests] of groups) {
    rows.push({ suite, id: "suite:" + suite });
    for (const test of tests) rows.push({ suite, id: "test:" + test.id, test });
  }
  return { rows, failures };
}

export function TestResults({ results, height = 320 }: { results: readonly TestResult[]; height?: number }) {
  const [failuresOnly, setFailuresOnly] = useState(false);
  const [expanded, setExpanded] = useState<string>();
  const { rows, failures } = useMemo(() => groupedRows(results, failuresOnly), [results, failuresOnly]);

  return (
    <Stack>
      <Copy>{`${results.length} ${results.length === 1 ? "test" : "tests"} · ${failures} failed`}</Copy>
      <Button
        variant="outline"
        selected={failuresOnly}
        onPress={() => {
          setFailuresOnly((value) => !value);
          setExpanded(undefined);
        }}
      >
        {failuresOnly ? "Show all tests" : "Show failures only"}
      </Button>
      <List<Row>
        layout={{ flex: 0, height, minHeight: height, maxHeight: height }}
        data={rows}
        keyExtractor={(row) => row.id}
        extraData={expanded}
        ListEmptyComponent={<Copy muted>{failuresOnly ? "No failures" : "No test results"}</Copy>}
        renderItem={({ item }) => {
          const { test } = item;
          if (!test) return <Copy muted>{item.suite}</Copy>;
          const open = test.id === expanded;
          return (
            <Stack key={item.id}>
              <Button
                variant="ghost"
                selected={open}
                accessibilityLabel={`${item.suite}, ${test.name}, ${test.status}, ${open ? "expanded" : "collapsed"}`}
                onPress={() => setExpanded(open ? undefined : test.id)}
              >{`${test.name} · ${test.status}`}</Button>
              {open &&
                (test.diagnostic ? (
                  <CodeBlock code={test.diagnostic.slice(0, 8192)} />
                ) : (
                  <Copy muted>No diagnostic</Copy>
                ))}
            </Stack>
          );
        }}
      />
    </Stack>
  );
}
