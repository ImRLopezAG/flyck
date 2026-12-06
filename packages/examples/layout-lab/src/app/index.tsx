import { createFileRoute, Link } from "nitro-router";
import { Text, View } from "nitro-ui-renderer";
// An aliased import of a colocated module: each platform resolves its own file.
import { greeting } from "@/app/modules/greeting";
import { PlatformBadge } from "./modules/PlatformBadge";

export const Route = createFileRoute("/")({
  screen: { title: "Layout Lab" },
  component: function Home() {
    return (
      <View layout={{ flex: 1, padding: 24, gap: 16 }}>
        <Text fontSize={20}>{greeting}</Text>
        <PlatformBadge />
        <Text>Routes live in src/app. Files under modules/ and __tests__/ are ordinary modules.</Text>
        <Link to="/about">
          <Text>About (iOS only)</Text>
        </Link>
      </View>
    );
  },
});
