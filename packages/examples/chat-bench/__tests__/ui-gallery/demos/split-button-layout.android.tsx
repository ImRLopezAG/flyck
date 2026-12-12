import { SplitButtonLayout } from "@flyck/ui/android";

export function SplitButtonLayoutDemo() {
  return (
    <SplitButtonLayout
      title="Send"
      icon="send"
      menu={["Schedule send", "Send without sound"]}
      onPress={() => console.log("send")}
      onMenuSelect={(index) => console.log(index)}
    />
  );
}
