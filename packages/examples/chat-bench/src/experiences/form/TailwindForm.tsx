import { View } from "nitro-ui-renderer";
import { ContactForm, type FrameProps } from "./ContactForm";

function TailwindFrame({ children, actions }: FrameProps) {
  if (actions) return <View className="gap-3 px-1">{children}</View>;
  return <View className="gap-2 rounded-[20px] bg-teal-100 p-5 dark:bg-teal-900">{children}</View>;
}

export function TailwindForm() {
  return <ContactForm Frame={TailwindFrame} />;
}
