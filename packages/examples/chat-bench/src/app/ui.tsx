import { useTheme } from "flyck";
import { Icon, type PlatformIcon } from "@flyck/ui";
import { Image, Text, View } from "nitro-ui-renderer";
import type { Avatar as AvatarImage } from "./directory";

/** The app's accent: a teal, our own, used for unread times, badges and prominent buttons. */
export const ACCENT = 0x1f9d8bff;
export const MISSED = 0xe5484dff;

/** A round avatar, with a ring when the person has a status update. */
export function Avatar({ image, size, ring = false }: { image: AvatarImage; size: number; ring?: boolean }) {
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
    <View
      layout={{ width: size, height: size, borderWidth: 2, alignItems: "center", justifyContent: "center" }}
      style={{ borderColor: ACCENT, cornerRadius: size / 2 }}
    >
      {picture}
    </View>
  );
}

/** A filled count or mark, as the chat list's unread and mention badges. */
export function Badge({ children }: { children: string }) {
  return (
    <View
      layout={{ minWidth: 20, height: 20, paddingHorizontal: 6, alignItems: "center", justifyContent: "center" }}
      style={{ background: ACCENT, cornerRadius: 10 }}
    >
      <Text fontSize={12} fontWeight="semibold" color={0xffffffff} numberOfLines={1}>
        {children}
      </Text>
    </View>
  );
}

/** Secondary text in the theme's colour. */
export function Secondary({ children, size = 15, lines = 1 }: { children: string; size?: number; lines?: number }) {
  const { colors } = useTheme();
  return (
    <Text fontSize={size} color={colors.secondaryText} numberOfLines={lines}>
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
  color?: number;
}) {
  const { colors } = useTheme();
  return (
    <Text fontSize={size} fontWeight={weight} color={color ?? colors.text} numberOfLines={1}>
      {children}
    </Text>
  );
}

/** An SF Symbol on iOS and a drawable on Android. */
export const icon = (ios: string, android?: string): PlatformIcon =>
  android === undefined ? { ios } : { ios, android };

export function SmallIcon({ name, color, size = 16 }: { name: PlatformIcon; color?: number; size?: number }) {
  const { colors } = useTheme();
  return <Icon icon={name} size={size} color={color ?? colors.secondaryText} />;
}
