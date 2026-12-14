import { Button } from "./button";
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from "./card";
import { Copy } from "./ai-common";
import { Stack } from "./layout";

export interface PlanSection {
  id: string;
  title: string;
  body: string;
}

/** Change version on every edit. The app owns persistence and approval. */
export function Plan({
  title,
  version,
  sections,
  approved = false,
  onEdit,
  onApprove,
}: {
  title: string;
  version: string;
  sections: readonly PlanSection[];
  approved?: boolean;
  onEdit?: (version: string, sectionId: string) => void;
  onApprove?: (version: string) => void;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{`Version ${version} · ${approved ? "Approved" : "Draft"}`}</CardDescription>
      </CardHeader>
      <CardContent>
        {sections.map((section) => (
          <Stack key={section.id} layout={{ paddingVertical: 8 }}>
            <Copy>{section.title}</Copy>
            <Copy muted>{section.body}</Copy>
            {onEdit && (
              <Button
                size="sm"
                variant="outline"
                accessibilityLabel={`Edit ${section.title}`}
                onPress={() => onEdit(version, section.id)}
              >
                Edit
              </Button>
            )}
          </Stack>
        ))}
      </CardContent>
      {!approved && onApprove && (
        <CardFooter>
          <Button
            key={version}
            disabled={!sections.length}
            onPress={() => onApprove(version)}
          >{`Approve version ${version}`}</Button>
        </CardFooter>
      )}
    </Card>
  );
}
