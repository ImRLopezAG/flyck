import { canSubmit } from "./ai-submit";
import { ScrollView, TextField } from "@flyck/ui";
import { ScrollViewContent } from "nitro-ui-renderer";
import { useScaledFontSize } from "flyck/kit";
import type { ReactNode } from "react";
import { Attachment, type AttachmentFile } from "./ai-attachment";
import { Button } from "./button";
import { Row, Stack } from "./layout";
import { useColors } from "./theme";

export interface DraftFiles {
  files: readonly AttachmentFile[];
  pick: () => void;
  remove: (id: string) => void;
  retry?: (id: string) => void;
  preview?: (file: AttachmentFile) => ReactNode;
  sent: (ids: string[]) => void;
}

export interface PromptInputProps {
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  onStop?: () => void;
  onRetry?: () => void;
  attachments?: DraftFiles;
  placeholder?: string;
}

export function PromptInput({
  value,
  onChange,
  onSend,
  onStop,
  onRetry,
  attachments,
  placeholder = "Message",
}: PromptInputProps) {
  const c = useColors();
  const scaled = useScaledFontSize();
  const files = attachments?.files ?? [];
  return (
    <Stack
      layout={{ padding: 12, borderWidth: 1 }}
      style={{ background: c.card, borderColor: c.input, cornerRadius: 14 }}
    >
      {attachments && files.length > 0 && (
        <ScrollView layout={{ maxHeight: 144, flexShrink: 1 }} contentInsetAdjustmentBehavior="never">
          <ScrollViewContent layout={{ gap: 8 }}>
            {files.map((file) => (
              <Attachment
                key={file.id}
                file={file}
                preview={attachments.preview?.(file)}
                onCancel={() => attachments.remove(file.id)}
                onRetry={attachments.retry ? () => attachments.retry?.(file.id) : undefined}
              />
            ))}
          </ScrollViewContent>
        </ScrollView>
      )}
      <TextField
        label={placeholder}
        placeholder={placeholder}
        borderless
        multiline={{ maxLines: 6 }}
        fontSize={scaled(16)}
        value={value}
        onChangeText={onChange}
        layout={{ minHeight: 44 }}
      />
      <Row layout={{ flexWrap: "wrap", justifyContent: "flex-end" }}>
        {attachments && (
          <Button variant="outline" onPress={attachments.pick}>
            Attach
          </Button>
        )}
        {onRetry && !onStop && (
          <Button variant="secondary" onPress={onRetry}>
            Retry
          </Button>
        )}
        {onStop ? (
          <Button onPress={onStop}>Stop</Button>
        ) : (
          <Button disabled={!canSubmit(value, files)} onPress={onSend}>
            Send
          </Button>
        )}
      </Row>
    </Stack>
  );
}
