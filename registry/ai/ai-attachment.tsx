import type { ReactNode } from "react";
import { Copy } from "./ai-common";
import { Button } from "./button";
import { Row, Stack } from "./layout";
import { useColors } from "./theme";

export interface AttachmentFile {
  id: string;
  name: string;
  status: "ready" | "uploading" | "failed";
  /** Fraction uploaded, from 0 to 1. */
  progress?: number;
  mediaType?: string;
  sizeBytes?: number;
}

export function Attachment({
  file,
  preview,
  onRetry,
  onCancel,
}: {
  file: AttachmentFile;
  /** Provide trusted local thumbnails separately from file metadata. */
  preview?: ReactNode;
  onRetry?: () => void;
  onCancel?: () => void;
}) {
  const colors = useColors();
  const progress = file.progress;
  const uploading = file.status === "uploading";
  const percent =
    uploading && progress !== undefined && Number.isFinite(progress)
      ? Math.round(100 * Math.min(1, Math.max(0, progress)))
      : undefined;
  const action = uploading ? "Cancel" : "Remove";
  const status = file.status === "failed" ? "Upload failed" : uploading ? "Uploading" : "Ready";
  return (
    <Row
      layout={{ padding: 8, borderWidth: 1, flexWrap: "wrap" }}
      style={{ cornerRadius: 10, borderColor: colors.border, background: colors.card }}
    >
      {preview}
      <Stack layout={{ flex: 1, minWidth: onCancel || onRetry ? 100 : 192, gap: 2 }}>
        <Copy>{file.name}</Copy>
        <Copy muted>
          {[
            file.mediaType,
            file.sizeBytes !== undefined ? `${file.sizeBytes} bytes` : "",
            status,
            percent !== undefined ? `${percent}%` : "",
          ]
            .filter(Boolean)
            .join(" · ")}
        </Copy>
      </Stack>
      {file.status === "failed" && onRetry && (
        <Button size="sm" variant="outline" accessibilityLabel={`Retry upload of ${file.name}`} onPress={onRetry}>
          Retry
        </Button>
      )}
      {onCancel && (
        <Button size="sm" variant="ghost" accessibilityLabel={`${action} ${file.name}`} onPress={onCancel}>
          {action}
        </Button>
      )}
    </Row>
  );
}
