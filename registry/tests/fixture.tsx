// Copy beside the installed files to capture one scene at a time from a full-screen route.
import { useState } from "react";
import { View } from "nitro-ui-renderer";
import { Separator } from "./separator";
import { Button } from "./button";
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "./card";
import { Field, FieldError, FieldLabel } from "./field";
import { Input } from "./input";
import { Switch } from "./switch";
import {
  Dialog,
  DialogTrigger,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  DialogClose,
} from "./dialog";
import { Sheet, SheetTrigger, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "./sheet";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "./select";
import { Calendar } from "./calendar";
import { DataTable } from "./data-table";
import { Sidebar, SidebarContent, SidebarInset, SidebarMenuButton, SidebarProvider, SidebarTrigger } from "./sidebar";
import { Toast } from "./toast";
import { Stack, Row } from "./layout";
import { ThemeProvider, useColors } from "./theme";
import type { Mode, Palette } from "./palette";

import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "./accordion";
import { AlertDialog } from "./alert-dialog";
import { Alert } from "./alert";
import { AspectRatio } from "./aspect-ratio";
import { Breadcrumb } from "./breadcrumb";
import { ButtonGroup } from "./button-group";
import { Carousel } from "./carousel";
import { Chart } from "./chart";
import { Checkbox } from "./checkbox";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "./collapsible";
import { Combobox } from "./combobox";
import { Command } from "./command";
import { ContextMenu } from "./context-menu";
import { DatePicker } from "./date-picker";
import { DirectionProvider } from "./direction";
import { Drawer, DrawerContent, DrawerTrigger } from "./drawer";
import { DropdownMenu } from "./dropdown-menu";
import { Empty } from "./empty";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "./hover-card";
import { InputGroup } from "./input-group";
import { InputOTP } from "./input-otp";
import { Item } from "./item";
import { Kbd } from "./kbd";
import { Menubar } from "./menubar";
import { NativeSelect } from "./native-select";
import { NavigationMenu } from "./navigation-menu";
import { Pagination } from "./pagination";
import { Popover, PopoverContent, PopoverTrigger } from "./popover";
import { Progress } from "./progress";
import { RadioGroup } from "./radio-group";
import { Resizable } from "./resizable";
import { ScrollArea } from "./scroll-area";
import { Skeleton } from "./skeleton";
import { Slider } from "./slider";
import { toast as notify } from "./sonner";
import { Spinner } from "./spinner";
import { Table } from "./table";
import { Tabs } from "./tabs";
import { Textarea } from "./textarea";
import { ToggleGroup } from "./toggle-group";
import { Toggle } from "./toggle";
import { Tooltip, TooltipContent, TooltipTrigger } from "./tooltip";
import { Typography } from "./typography";
const options = [
  { label: "Paid", value: "paid" },
  { label: "Pending", value: "pending" },
];
const links = [
  { id: "home", title: "Home", onPress: () => void notify("Home selected") },
  { id: "shop", title: "Shop", onPress: () => void notify("Shop selected") },
];
const rows = [
  { id: "INV001", status: "Paid" },
  { id: "INV002", status: "Pending" },
];
export const scenes = [
  "entry",
  "selection",
  "navigation",
  "messages",
  "menus",
  "search",
  "report",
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
  const [status, setStatus] = useState("paid");
  const [date, setDate] = useState("2026-12-14");
  const [price, setPrice] = useState("49");
  const [code, setCode] = useState("123");
  const [notes, setNotes] = useState("Delivered");
  const [shipping, setShipping] = useState(true);
  const [amount, setAmount] = useState(30);
  const [bold, setBold] = useState(true);
  const [filters, setFilters] = useState(["paid"]);
  const [page, setPage] = useState(2);
  const [email, setEmail] = useState("ada@");
  const [visible, setVisible] = useState(true);
  const [saved, setSaved] = useState(false);
  const valid = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email);
  switch (scene) {
    case "entry":
      return (
        <Stack>
          <NativeSelect label="Status" options={options} value={status} onValueChange={setStatus} />
          <DatePicker label="Start" value={date} onValueChange={setDate} />
          <InputGroup label="Price" prefix="$" value={price} onChangeText={setPrice} />
          <InputOTP label="Security code" value={code} onChangeText={setCode} />
          <Textarea label="Notes" value={notes} onChangeText={setNotes} />
        </Stack>
      );
    case "selection":
      return (
        <Stack>
          <Checkbox label="Include shipping" checked={shipping} onCheckedChange={setShipping} />
          <RadioGroup label="Status" options={options} value={status} onValueChange={setStatus} />
          <Slider label="Amount" value={amount} onValueChange={setAmount} />
          <Toggle label="Bold" pressed={bold} onPressedChange={setBold} />
          <ToggleGroup label="Filters" options={options} type="multiple" value={filters} onValueChange={setFilters} />
          <Progress label="Uploaded" value={72} />
          <Spinner />
          <Skeleton />
        </Stack>
      );
    case "navigation":
      return (
        <DirectionProvider dir="rtl">
          <Stack>
            <Breadcrumb ancestors={links} current="Orders" />
            <NavigationMenu items={links} activeId="home" />
            <ButtonGroup
              items={[
                { id: "edit", children: "Edit", onPress: () => void notify("Edit selected") },
                { id: "copy", children: "Copy", onPress: () => void notify("Copy selected") },
              ]}
            />
            <Tabs
              items={[
                { id: "one", title: "Orders", render: () => <Item title="Order 1" variant="outline" /> },
                { id: "two", title: "Customers", render: () => <Item title="Ada" variant="outline" /> },
              ]}
            />
            <Pagination page={page} pageCount={4} onPageChange={setPage} />
            <Kbd accessibilityLabel="Command K">⌘ K</Kbd>
          </Stack>
        </DirectionProvider>
      );
    case "messages":
      return (
        <Stack>
          <Alert title="Payment failed" variant="destructive" description="Try another card." />
          <AlertDialog
            options={{
              title: "Remove order?",
              action: "Remove",
              destructive: true,
              onConfirm: () => notify.success("Order removed"),
            }}
          >
            Remove
          </AlertDialog>
          <Accordion defaultValue="details">
            <AccordionItem value="details">
              <AccordionTrigger>Details</AccordionTrigger>
              <AccordionContent>
                <Typography>Shipping included</Typography>
              </AccordionContent>
            </AccordionItem>
          </Accordion>
          <Collapsible>
            <CollapsibleTrigger>History</CollapsibleTrigger>
            <CollapsibleContent>
              <Typography>Order placed on Monday</Typography>
            </CollapsibleContent>
          </Collapsible>
          <Empty title="No invoices" action={<Button onPress={() => notify.success("Created")}>Create</Button>} />
        </Stack>
      );
    case "menus":
      return (
        <Stack>
          <DropdownMenu title="File" items={links} />
          <Menubar menus={[{ title: "File", items: links }]} />
          <ContextMenu items={links}>
            <Typography>Hold for actions</Typography>
          </ContextMenu>
          <Drawer>
            <DrawerTrigger>Details</DrawerTrigger>
            <DrawerContent>
              <Typography>Details</Typography>
            </DrawerContent>
          </Drawer>
          <HoverCard>
            <HoverCardTrigger>Profile</HoverCardTrigger>
            <HoverCardContent>Preview</HoverCardContent>
          </HoverCard>
          <Popover>
            <PopoverTrigger>Options</PopoverTrigger>
            <PopoverContent>More options</PopoverContent>
          </Popover>
          <Tooltip>
            <TooltipTrigger>Help</TooltipTrigger>
            <TooltipContent>Get help</TooltipContent>
          </Tooltip>
        </Stack>
      );
    case "search":
      return (
        <Stack>
          <Combobox label="Status" items={options} />
          <Command items={options} selected={status} onSelect={setStatus} />
          <Carousel height={100}>
            <Typography>First slide</Typography>
            <Typography>Second slide</Typography>
          </Carousel>
          <AspectRatio ratio={4}>
            <Skeleton layout={{ flex: 1 }} />
          </AspectRatio>
        </Stack>
      );
    case "report":
      return (
        <Resizable
          first={
            <ScrollArea>
              <Chart
                label="Orders"
                data={[
                  { label: "Mon", value: 4 },
                  { label: "Tue", value: 12 },
                ]}
              />
            </ScrollArea>
          }
          second={
            <Table
              rows={rows}
              getRowId={(row) => row.id}
              columns={[{ id: "status", header: "Status", cell: (row) => row.status }]}
            />
          }
        />
      );
    case "controls":
      return (
        <Card>
          <CardHeader>
            <CardTitle>Notifications</CardTitle>
            <CardDescription>Manage email delivery.</CardDescription>
            <CardAction>
              <Switch defaultChecked accessibilityLabel="Email delivery" />
            </CardAction>
          </CardHeader>
          <CardContent>
            <Field>
              <FieldLabel>Email</FieldLabel>
              <Input
                focused
                value={email}
                onChangeText={(next) => {
                  setEmail(next);
                  setSaved(false);
                }}
              />
              {!valid && <FieldError>Enter a valid email.</FieldError>}
            </Field>
          </CardContent>
          <CardFooter>
            <Button disabled={!valid} onPress={() => setSaved(true)}>
              {saved ? "Saved" : "Save"}
            </Button>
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
          <Separator />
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
          <DialogTrigger>Edit profile</DialogTrigger>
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
          <SheetTrigger>Account settings</SheetTrigger>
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
            <SelectItem value="orange">Orange</SelectItem>
            <SelectItem value="pear" disabled>
              Pear
            </SelectItem>
          </SelectContent>
        </Select>
      );
    case "calendar":
      return <Calendar today={new Date(2026, 11, 14)} defaultSelected={new Date(2026, 11, 16)} />;
    case "toast":
      return visible ? (
        <Toast title="Saved" description="Delivery updated." dismiss={() => setVisible(false)} />
      ) : (
        <Button onPress={() => setVisible(true)}>Show toast</Button>
      );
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

export function Fixture({ mode, scene, palette }: { mode: Mode; scene: Scene; palette?: Palette }) {
  return (
    <ThemeProvider mode={mode} palette={palette}>
      <Surface scene={scene} />
    </ThemeProvider>
  );
}
