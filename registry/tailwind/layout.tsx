import { View, type ViewProps } from "nitro-ui-renderer";
import type {} from "@flyck/style";

export function Row(props: ViewProps) {
  return <View className="flex-row items-center gap-2" {...props} />;
}

export function Stack(props: ViewProps) {
  return <View className="flex-col gap-2" {...props} />;
}

export function ButtonFace(props: ViewProps) {
  return <View className="flex-row items-center justify-center gap-2 rounded-[8px]" {...props} />;
}

export function InputFrame(props: ViewProps) {
  return <View className="flex-row items-center border rounded-[8px]" {...props} />;
}

export function CardFrame(props: ViewProps) {
  return <View className="flex-col gap-6 py-6 border rounded-[14px]" {...props} />;
}

export function CardInset(props: ViewProps) {
  return <View className="flex-col px-6" {...props} />;
}
