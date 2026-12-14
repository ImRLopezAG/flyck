import { useRef, useState } from "react";
import type { TextFieldHandle } from "@flyck/ui";
import { Motion, motionPresets } from "flyck/motion";
import { Copy } from "./ai-common";
import { Input } from "./input";
import { Button } from "./button";
import { Stack, Row } from "./layout";

export interface Question {
  id: string;
  label: string;
  required?: boolean;
  /** Omit options for a text-only question. */
  options?: readonly { id: string; label: string }[];
  multiple?: boolean;
  allowText?: boolean;
}
export interface Answer {
  choices: string[];
  text: string;
}

/** Key by questionnaire ID. Use stable, distinct question and option IDs. */
export function Questionnaire({
  questions,
  onSubmit,
}: {
  questions: readonly Question[];
  onSubmit: (answers: ReadonlyMap<string, Answer>) => void;
}) {
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState(new Map<string, Answer>());
  const [invalid, setInvalid] = useState(false);
  const input = useRef<TextFieldHandle>(null);
  const index = Math.min(step, questions.length - 1);
  const question = questions[index];
  if (!question) return null;
  const { id, label, required, options, multiple, allowText } = question;
  const answer = answers.get(id) ?? { choices: [], text: "" };
  const textAllowed = !options?.length || allowText;
  function edit(value: Answer) {
    setInvalid(false);
    setAnswers(new Map(answers).set(id, value));
  }
  function advance(skip: boolean) {
    const next = new Map(answers);
    if (skip || (!answer.choices.length && !answer.text.trim())) {
      if (required) {
        setInvalid(true);
        input.current?.focus();
        return;
      }
      next.delete(id);
    }
    setInvalid(false);
    setAnswers(next);
    if (index === questions.length - 1) onSubmit(next);
    else setStep(index + 1);
  }
  return (
    <Motion.View key={id} {...motionPresets.fade}>
      <Stack>
        <Copy muted>{`Question ${index + 1} of ${questions.length} · ${required ? "Required" : "Optional"}`}</Copy>
        <Copy>{label}</Copy>
        {options?.map((option) => {
          const selected = answer.choices.includes(option.id);
          return (
            <Button
              key={option.id}
              variant={selected ? "secondary" : "outline"}
              selected={selected}
              accessibilityLabel={`${label}, ${option.label}, ${multiple ? "multiple choice" : "single choice"}`}
              onPress={() =>
                edit({
                  text: multiple ? answer.text : "",
                  choices: selected
                    ? answer.choices.filter((choice) => choice !== option.id)
                    : multiple
                      ? [...answer.choices, option.id]
                      : [option.id],
                })
              }
            >{`${selected ? "✓ " : ""}${option.label}`}</Button>
          );
        })}
        {textAllowed && (
          <Input
            ref={input}
            autoFocus={!options?.length}
            value={answer.text}
            invalid={invalid}
            placeholder="Your answer"
            accessibilityLabel={invalid ? label + ", answer required" : label}
            onChangeText={(text) => edit({ text, choices: multiple || !text.trim() ? answer.choices : [] })}
          />
        )}
        {invalid && <Copy>An answer is required.</Copy>}
        <Row layout={{ flexWrap: "wrap" }}>
          {index > 0 && (
            <Button
              variant="ghost"
              onPress={() => {
                setInvalid(false);
                setStep(index - 1);
              }}
            >
              Back
            </Button>
          )}
          {!required && (
            <Button variant="ghost" onPress={() => advance(true)}>
              Skip
            </Button>
          )}
          <Button onPress={() => advance(false)}>{index === questions.length - 1 ? "Submit" : "Next"}</Button>
        </Row>
      </Stack>
    </Motion.View>
  );
}
