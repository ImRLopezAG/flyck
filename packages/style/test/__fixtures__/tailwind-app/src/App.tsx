import { Text, View } from "nitro-ui-renderer";

export function Title() {
  return <Text className="text-lg font-semibold ios:font-medium">Hello</Text>;
}

export function Card() {
  return <View className="p-4 rounded-card bg-brand dark:bg-zinc-900 active:scale-95 transition-transform" />;
}

export function Plain() {
  return <View className="card-pad rounded-card" />;
}

export function Surface() {
  return <View className="brand-surface pt-safe pb-safe-or-4" />;
}

export function Grid() {
  return <View className="grid grid-cols-2" />;
}

export function Branded() {
  return <View className="bg-brand" />;
}
