import { expectTypeOf, test } from "vite-plus/test";
import { getNotification, notify, type NotificationId } from "@flyck/notifications";
import {
  createNotification,
  HStack,
  Image,
  Text,
  VStack,
  type StandardSchemaV1,
} from "@flyck/notifications/notification";

// What *.notification.tsx files declare, and what the generated notifications.gen.ts registers.
// The router is the one route-api.test-d.ts registers: /notes and /notes/$id.
const noteShared = createNotification("note-shared")({
  validateData: (data: { id: string; from: string; avatar?: string }) => data,
  content: ({ data }) => {
    expectTypeOf(data).toEqualTypeOf<{ id: string; from: string; avatar?: string }>();
    return { title: data.from, to: "/notes/$id", params: { id: data.id }, channel: "messages" };
  },
  expanded: ({ data }) => (
    <VStack spacing={6}>
      <HStack spacing={8}>
        <Image src={data.avatar} size={28} round />
        <Text font="headline">{data.from}</Text>
      </HStack>
    </VStack>
  ),
});

declare const reminderSchema: StandardSchemaV1<{ at: string }, { at: Date }>;
const reminder = createNotification("reminder")({
  validateData: reminderSchema,
  content: ({ data }) => {
    expectTypeOf(data).toEqualTypeOf<{ at: Date }>();
    return { title: "Reminder", body: data.at.toISOString() };
  },
});

declare module "flyck" {
  interface Register {
    notifications: {
      "note-shared": typeof noteShared;
      reminder: typeof reminder;
    };
  }
}

test("notification ids come from the registry", () => {
  expectTypeOf<NotificationId>().toEqualTypeOf<"note-shared" | "reminder">();
  // @ts-expect-error no notification has this id
  void notify({ from: "note-deleted", data: {} });
  // @ts-expect-error no notification has this id
  getNotification("note-deleted");
});

test("notify takes the validator's input as data", () => {
  void notify({ from: "note-shared", data: { id: "1", from: "Maya" } });
  void notify({ from: "reminder", data: { at: "2026-12-12" }, trigger: { seconds: 60 } });
  // @ts-expect-error from is missing
  void notify({ from: "note-shared", data: { id: "1" } });
  // @ts-expect-error the schema's input takes at as a string
  void notify({ from: "reminder", data: { at: new Date() } });
  void getNotification("note-shared").show({ id: "1", from: "Maya" }, { id: "note-1" });
  // @ts-expect-error id has the wrong type
  void getNotification("note-shared").show({ id: 1, from: "Maya" });
});

test("content's route is typed against the route tree", () => {
  createNotification("bad-route")({
    validateData: (data: { id: string }) => data,
    // @ts-expect-error /nope is not a route
    content: () => ({ title: "x", to: "/nope" }),
  });
  createNotification("missing-params")({
    validateData: (data: { id: string }) => data,
    // @ts-expect-error /notes/$id needs params
    content: () => ({ title: "x", to: "/notes/$id" }),
  });
  createNotification("no-route")({
    validateData: (data: object) => data,
    content: () => ({ title: "x" }),
  });
});

test("Image checks its props", () => {
  <Image src="https://example.com/a.png" height={120} fit="fit" />;
  // @ts-expect-error not a fit
  <Image src="a" fit="stretch" />;
});
