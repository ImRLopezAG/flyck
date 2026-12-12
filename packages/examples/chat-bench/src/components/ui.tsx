import { stylex } from "@flyck/style";
import { useTheme } from "flyck";
import { Icon, type PlatformIcon } from "@flyck/ui";
import { Image, TapGestureRecognizer, Text, View, type ColorValue, type ViewProps } from "nitro-ui-renderer";
import { useMemo, useRef } from "react";
import { ME, type Avatar as AvatarImage } from "../lib/directory";
import { useProfile } from "../lib/profile";
import { ImageFactory, ImageLoader } from "nitro-ui-renderer/hybrids";

/** The app's accent: a teal, our own, used for unread times, badges and prominent buttons. */
export const ACCENT = 0x1f9d8bff;
export const MISSED = 0xe5484dff;

const fileLoaders = new Map<string, ImageLoader>();

/** A picture from a file on the device, such as a photo the user picked, decoded once. */
export function fileImage(path: string): ImageLoader {
  let loader = fileLoaders.get(path);
  if (loader === undefined) {
    loader = new ImageLoader(() => ImageFactory.loadFromFileAsync(path.replace(/^file:\/\//, "")), {
      allowCaching: true,
    });
    fileLoaders.set(path, loader);
  }
  return loader;
}

/** The user's own avatar: the photo they picked, or the generated one. */
export function MyAvatar({ size }: { size: number }) {
  const photo = useProfile((profile) => profile.photo);
  return <Avatar image={photo === "" ? ME.avatar : fileImage(photo)} size={size} />;
}

// The status ring in StyleX; its size comes from the avatar's.
const avatar = stylex.create({
  ring: { borderWidth: 2, borderColor: "#1f9d8b", alignItems: "center", justifyContent: "center" },
});

/** A round avatar, with a ring when the person has a status update. */
export function Avatar({
  image,
  size,
  ring = false,
}: {
  /** A generated avatar, or a loader such as `fileImage` for a picked photo. */
  image: AvatarImage;
  size: number;
  ring?: boolean;
}) {
  const inner = ring ? size - 6 : size;
  const picture = (
    <Image
      image={image}
      resizeMode="cover"
      layout={{ width: inner, height: inner, overflow: "hidden" }}
      style={{ cornerRadius: inner / 2 }}
    />
  );
  if (!ring) return picture;
  return (
    <View {...stylex.props(avatar.ring)} layout={{ width: size, height: size }} style={{ cornerRadius: size / 2 }}>
      {picture}
    </View>
  );
}

/** A filled count or mark, as the chat list's unread and mention badges. */
export function Badge({ children }: { children: string }) {
  return (
    <View className="min-w-5 h-5 px-1.5 items-center justify-center rounded-[10px] bg-accent">
      <Text fontSize={12} fontWeight="semibold" color={0xffffffff} numberOfLines={1} iosRenderer="core-text">
        {children}
      </Text>
    </View>
  );
}

/** Secondary text in the theme's colour. */
export function Secondary({ children, size = 15, lines = 1 }: { children: string; size?: number; lines?: number }) {
  const { colors } = useTheme();
  // One line draws with Core Text; wrapping text keeps the default renderer.
  return lines === 1 ? (
    <Text fontSize={size} color={colors.secondaryText} numberOfLines={1} iosRenderer="core-text">
      {children}
    </Text>
  ) : (
    <Text fontSize={size} color={colors.secondaryText} numberOfLines={lines} iosRenderer="label">
      {children}
    </Text>
  );
}

/** Primary text in the theme's colour. */
export function Title({
  children,
  size = 17,
  weight = "semibold",
  color,
}: {
  children: string;
  size?: number;
  weight?: "regular" | "medium" | "semibold" | "bold";
  color?: ColorValue;
}) {
  const { colors } = useTheme();
  return (
    <Text fontSize={size} fontWeight={weight} color={color ?? colors.text} numberOfLines={1} iosRenderer="core-text">
      {children}
    </Text>
  );
}

/** The Material drawable (android/app/src/main/res/drawable) drawn for each SF Symbol the app uses. */
const ANDROID_GLYPHS: Record<string, string> = {
  archivebox: "ic_archive",
  checkmark: "ic_check",
  "checkmark.double": "ic_done_all",
  "camera.fill": "ic_camera",
  "mic.fill": "ic_mic",
  "pin.fill": "ic_pin",
  "chevron.right": "ic_chevron_right",
  "video.fill": "ic_videocam",
  "phone.arrow.up.right": "ic_call_made",
  "phone.arrow.down.left": "ic_call_received",
  phone: "ic_tab_calls",
  calendar: "ic_event",
  "circle.grid.3x3": "ic_dialpad",
  "info.circle": "ic_info",
  message: "ic_chat",
};

/**
 * An SF Symbol on iOS and its Material drawable on Android. A symbol iOS has no single glyph for,
 * such as the double tick, names one: `checkmark.double` draws `checkmark` on iOS.
 */
export const icon = (ios: string): PlatformIcon => {
  const android = ANDROID_GLYPHS[ios];
  const symbol = ios === "checkmark.double" ? "checkmark" : ios;
  return android === undefined ? { ios: symbol } : { ios: symbol, android };
};

export function SmallIcon({ name, color, size = 16 }: { name: PlatformIcon; color?: number; size?: number }) {
  const { colors } = useTheme();
  return <Icon icon={name} size={size} color={color ?? colors.secondaryText} />;
}

/** A view that calls `onPress` when tapped; its callback can change without remaking the recogniser. */
export function Pressable({ onPress, ...view }: ViewProps & { onPress: () => void }) {
  const latest = useRef(onPress);
  latest.current = onPress;
  const gestures = useMemo(() => {
    const tap = new TapGestureRecognizer();
    tap.onTap = () => latest.current();
    return [tap];
  }, []);
  return <View {...view} gestureRecognizers={gestures} />;
}

/** A round button with a glyph, as the trailing camera and pencil of My status. */
export function RoundIconButton({
  name,
  label,
  onPress,
  size = 36,
}: {
  name: PlatformIcon;
  label: string;
  onPress: () => void;
  size?: number;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      layout={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}
      style={{ background: colors.background, cornerRadius: size / 2 }}
    >
      <Icon icon={name} size={size * 0.5} color={colors.text} accessibilityLabel={label} />
    </Pressable>
  );
}

/** A capsule button with an optional glyph: Follow, Edit, Share, Explore more. */
export function Pill({
  title,
  icon: glyph,
  onPress,
  filled = false,
  grow = false,
  height = 34,
}: {
  title: string;
  icon?: PlatformIcon;
  onPress: () => void;
  /** The accent fill, for the main action; otherwise the quiet grey. */
  filled?: boolean;
  /** Takes the row's free width, for a pair of equal buttons or a full-width one. */
  grow?: boolean;
  height?: number;
}) {
  const { colors } = useTheme();
  const tint = filled ? 0xffffffff : colors.text;
  return (
    <Pressable
      onPress={onPress}
      layout={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 6,
        height,
        paddingHorizontal: 14,
        ...(grow ? { flex: 1 } : {}),
      }}
      style={{ background: filled ? ACCENT : colors.card, cornerRadius: height / 2 }}
    >
      {glyph === undefined ? null : <Icon icon={glyph} size={16} color={tint} />}
      <Title size={15} weight="semibold" color={tint}>
        {title}
      </Title>
    </Pressable>
  );
}
