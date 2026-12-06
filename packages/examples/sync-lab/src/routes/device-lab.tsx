// device — begin
import { useEffect, useState } from "react";
import { createFileRoute, useTheme } from "nitro-router";
import {
  clipboard,
  haptics,
  imagePicker,
  review,
  useClipboard,
  type HapticImpactStyle,
  type PickedMedia,
} from "nitro-router/device";
import { Form, ListItem, ScrollView, Section } from "nitro-router/ui";
import { Platform } from "nitro-ui-core";
import { Image, ScrollViewContent, Text, View } from "nitro-ui-renderer";
import { ImageFactory, type Image as NativeImage } from "nitro-ui-renderer/hybrids";

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));
/** SF Symbols for iOS rows. Android has no bundled symbol set here, so its rows carry no icon. */
const ios = (symbol: string) => (Platform.OS === "ios" ? { ios: symbol, android: "" } : undefined);
const IMPACTS: HapticImpactStyle[] = ["light", "medium", "heavy", "soft", "rigid"];

/** One picked photo as a square thumbnail; a video, which has no image to show, as its name. */
function Thumbnail({ item }: { item: PickedMedia }) {
  const { colors } = useTheme();
  const [image, setImage] = useState<NativeImage | undefined>();
  useEffect(() => {
    if (item.type !== "image") return;
    let current = true;
    void ImageFactory.loadFromFileAsync(item.uri.replace(/^file:\/\//, "")).then((loaded) => {
      if (current) setImage(loaded);
    });
    return () => {
      current = false;
    };
  }, [item]);
  return (
    <View
      layout={{ width: 96, height: 96, justifyContent: "center", alignItems: "center", overflow: "hidden" }}
      style={{ background: colors.border, cornerRadius: 12 }}
    >
      {image === undefined ? (
        <Text fontSize={12}>{item.type === "video" ? "video" : "…"}</Text>
      ) : (
        <Image image={image} resizeMode="cover" layout={{ width: 96, height: 96 }} />
      )}
    </View>
  );
}

// Device checks for the helpers: one row per haptic, the clipboard, the review prompt and the photo
// picker. `myapp://device-lab` opens it.
export const Route = createFileRoute("/device-lab")({
  screen: { title: "Device lab" },
  component: function DeviceLab() {
    const board = useClipboard();
    const [status, setStatus] = useState("idle");
    const [picked, setPicked] = useState<PickedMedia[]>([]);
    const [pasted, setPasted] = useState("not read");
    const run = async (label: string, action: () => Promise<string>) => {
      setStatus(`${label}…`);
      try {
        setStatus(`${label}: ${await action()}`);
      } catch (error) {
        setStatus(`${label} failed: ${message(error)}`);
      }
    };
    const pick = (label: string, options: Parameters<typeof imagePicker.pick>[0]) =>
      run(label, async () => {
        const items = await imagePicker.pick(options);
        setPicked(items);
        return `${items.length} picked`;
      });
    return (
      <ScrollView>
        <ScrollViewContent>
          <Form layout={{ paddingTop: 16, minHeight: "100%" }}>
            <Section header="Haptics">
              {IMPACTS.map((style) => (
                <ListItem
                  key={style}
                  title={`Impact, ${style}`}
                  icon={ios("hand.tap")}
                  onPress={() => haptics.impact(style)}
                />
              ))}
              <ListItem title="Notification, success" icon={ios("bell")} onPress={() => haptics.notify("success")} />
              <ListItem title="Notification, warning" icon={ios("bell")} onPress={() => haptics.notify("warning")} />
              <ListItem title="Notification, error" icon={ios("bell")} onPress={() => haptics.notify("error")} />
              <ListItem title="Selection" icon={ios("hand.point.up.left")} onPress={() => haptics.selection()} />
            </Section>
            <Section
              header="Clipboard"
              footer={
                Platform.OS === "ios"
                  ? "Reading shows the system paste prompt when the text came from another app."
                  : "Android 13 and later show a preview when text is copied. Reading works only while the app is focused."
              }
            >
              <ListItem
                title="Copy text"
                subtitle="Copies a link to this screen"
                icon={ios("doc.on.doc")}
                onPress={() => {
                  clipboard.set("myapp://device-lab");
                  // Android 13 and later show their own preview, and on 12 and earlier nothing confirms
                  // a copy, so only iOS gets a line here.
                  if (Platform.OS === "ios") setStatus("copied");
                }}
              />
              <ListItem
                title="Paste"
                icon={ios("doc.on.clipboard")}
                // A native Paste action is unavailable while the clipboard holds no text.
                style={board.hasText ? undefined : { opacity: 0.4 }}
                onPress={
                  board.hasText
                    ? () =>
                        void run("paste", async () => {
                          const text = await board.paste();
                          setPasted(text ?? "none");
                          return text ?? "none";
                        })
                    : undefined
                }
              />
              <ListItem title="Last read" icon={ios("text.quote")} trailing={pasted.slice(0, 24)} />
            </Section>
            <Section
              header="Review"
              footer="The system decides whether the prompt shows, and does not say. It may not appear in debug builds, or on an Android build not installed from Play."
            >
              <ListItem
                title="Request a review"
                icon={ios("star")}
                onPress={() =>
                  void run("review", async () => {
                    await review.request();
                    return "requested";
                  })
                }
              />
            </Section>
            <Section header="Photo picker" footer="The system picker needs no permission.">
              <ListItem title="Pick a photo" icon={ios("photo")} onPress={() => void pick("photo", { limit: 1 })} />
              <ListItem
                title="Pick up to 5 photos"
                icon={ios("photo.on.rectangle")}
                onPress={() => void pick("photos", { limit: 5, quality: 0.8 })}
              />
              <ListItem
                title="Pick photos or videos"
                icon={ios("photo.on.rectangle")}
                onPress={() => void pick("media", { media: "all", limit: 3 })}
              />
              {picked.length === 0 ? null : (
                <View layout={{ flexDirection: "row", flexWrap: "wrap", gap: 8, padding: 16 }}>
                  {picked.map((item) => (
                    <Thumbnail key={item.uri} item={item} />
                  ))}
                </View>
              )}
            </Section>
            <Section header="Status">
              <ListItem title={status.slice(0, 120)} />
            </Section>
          </Form>
        </ScrollViewContent>
      </ScrollView>
    );
  },
});
// device — end
