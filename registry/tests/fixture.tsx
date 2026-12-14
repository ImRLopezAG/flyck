// Copy beside the installed files to capture one scene at a time from a full-screen route.
import { View } from "nitro-ui-renderer";
import { Button } from "./button";
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "./card";
import { Field, FieldError, FieldLabel } from "./field";
import { Input } from "./input";
import { Switch } from "./switch";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  DialogClose,
} from "./dialog";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "./sheet";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "./select";
import { Calendar } from "./calendar";
import { DataTable } from "./data-table";
import { Sidebar, SidebarContent, SidebarInset, SidebarMenuButton, SidebarProvider, SidebarTrigger } from "./sidebar";
import { Toast } from "./toast";
import { Stack, Row } from "./layout";
import { ThemeProvider, useColors } from "./theme";
import type { Mode } from "./palette";

const rows = [
  { id: "INV001", status: "Paid" },
  { id: "INV002", status: "Pending" },
];
export const scenes = [
  "controls",
  "buttons",
  "dialog",
  "sheet",
  "select",
  "calendar",
  "toast",
  "sidebar",
  "data-table",
] as const;
type Scene = (typeof scenes)[number];

function Content({ scene }: { scene: Scene }) {
  switch (scene) {
    case "controls":
      return (
        <Card>
          <CardHeader>
            <CardTitle>Notifications</CardTitle>
            <CardDescription>Manage email delivery.</CardDescription>
            <CardAction>
              <Switch checked accessibilityLabel="Email delivery" />
            </CardAction>
          </CardHeader>
          <CardContent>
            <Field>
              <FieldLabel>Email</FieldLabel>
              <Input focused defaultValue="ada@" />
              <FieldError>Enter a valid email.</FieldError>
            </Field>
          </CardContent>
          <CardFooter>
            <Button>Save</Button>
          </CardFooter>
        </Card>
      );
    case "buttons":
      return (
        <Stack>
          {(["default", "secondary", "outline", "ghost", "destructive", "link"] as const).map((variant) => (
            <Button key={variant} variant={variant}>
              {variant}
            </Button>
          ))}
          <Row>
            <Button size="xs">Tiny</Button>
            <Button size="sm">Small</Button>
            <Button size="lg">Large</Button>
          </Row>
          <Row>
            <Button disabled>Disabled</Button>
            <Button loading>Wait</Button>
            <Button focused>Focus</Button>
          </Row>
          <Switch accessibilityLabel="Muted" disabled />
        </Stack>
      );
    case "dialog":
      return (
        <Dialog defaultOpen>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Edit profile</DialogTitle>
              <DialogDescription>Make changes here.</DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <DialogClose>Done</DialogClose>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      );
    case "sheet":
      return (
        <Sheet defaultOpen>
          <SheetContent>
            <SheetHeader>
              <SheetTitle>Account</SheetTitle>
              <SheetDescription>Update your email.</SheetDescription>
            </SheetHeader>
          </SheetContent>
        </Sheet>
      );
    case "select":
      return (
        <Select defaultValue="apple" defaultOpen>
          <SelectTrigger accessibilityLabel="Fruit">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="apple">Apple</SelectItem>
            <SelectItem value="pear" disabled>
              Pear
            </SelectItem>
          </SelectContent>
        </Select>
      );
    case "calendar":
      return <Calendar today={new Date(2026, 11, 14)} defaultSelected={new Date(2026, 11, 16)} />;
    case "toast":
      return <Toast title="Saved" description="Delivery updated." dismiss={() => {}} />;
    case "sidebar":
      return (
        <SidebarProvider defaultOpenMobile>
          <Sidebar>
            <SidebarContent>
              <SidebarMenuButton isActive>Inbox</SidebarMenuButton>
            </SidebarContent>
          </Sidebar>
          <SidebarInset>
            <SidebarTrigger />
          </SidebarInset>
        </SidebarProvider>
      );
    case "data-table":
      return (
        <DataTable
          data={rows}
          getRowId={(row) => row.id}
          columns={[
            { id: "id", header: "Invoice", cell: (row) => row.id, compare: (a, b) => a.id.localeCompare(b.id) },
            { id: "status", header: "Status", cell: (row) => row.status },
          ]}
        />
      );
  }
}

function Surface({ scene }: { scene: Scene }) {
  return (
    <View
      layout={{ flex: 1, padding: scene === "sidebar" ? 0 : 16, justifyContent: "center" }}
      style={{ background: useColors().background }}
    >
      <Content scene={scene} />
    </View>
  );
}

export function Fixture({ mode, scene }: { mode: Mode; scene: Scene }) {
  return (
    <ThemeProvider mode={mode}>
      <Surface scene={scene} />
    </ThemeProvider>
  );
}
