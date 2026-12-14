import { Children, createContext, isValidElement, useContext, type ReactNode } from "react";
import { Image } from "@flyck/image";
import { AccessibleView, useScaledFontSize } from "flyck/kit";
import { Text, View } from "nitro-ui-renderer";
import { useColors } from "./theme";

const Diameter = createContext(32);

export function Avatar({
  size = "default",
  children,
  accessibilityLabel,
}: {
  size?: "sm" | "default" | "lg";
  children: ReactNode;
  accessibilityLabel?: string;
}) {
  const diameter = { sm: 24, default: 32, lg: 40 }[size];
  const nodes = Children.toArray(children);
  const image = nodes.find((node) => isValidElement(node) && node.type === AvatarImage);
  const alt = isValidElement<{ alt?: string }>(image) ? image.props.alt : undefined;
  return (
    <AccessibleView
      accessibilityLabel={accessibilityLabel ?? alt}
      layout={{ width: diameter, height: diameter, overflow: "hidden" }}
      style={{ cornerRadius: diameter / 2 }}
    >
      <Diameter.Provider value={diameter}>
        {nodes.filter((node) => node !== image)}
        {image}
      </Diameter.Provider>
    </AccessibleView>
  );
}

export function AvatarImage({ src }: { src: string; alt?: string }) {
  const diameter = useContext(Diameter);
  return (
    <Image
      source={src}
      contentFit="cover"
      layout={{ position: "absolute", top: 0, left: 0, width: diameter, height: diameter }}
    />
  );
}

export function AvatarFallback({ children }: { children: string }) {
  const c = useColors();
  const scaled = useScaledFontSize();
  const diameter = useContext(Diameter);
  return (
    <View layout={{ flex: 1, alignItems: "center", justifyContent: "center" }} style={{ background: c.muted }}>
      <Text
        numberOfLines={1}
        iosRenderer="core-text"
        color={c.mutedForeground}
        fontSize={scaled(diameter === 24 ? 12 : 14)}
      >
        {children}
      </Text>
    </View>
  );
}
