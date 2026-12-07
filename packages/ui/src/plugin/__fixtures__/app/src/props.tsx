import { Button } from "@flyck/ui";

export function Save() {
  return <Button title="Save" ios={{ role: "ios-only-role" }} android={{ ripple: "android-only-ripple" }} />;
}
