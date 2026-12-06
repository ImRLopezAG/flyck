import { createFileRoute } from "nitro-router";
import { Gauge } from "nitro-router/ui/ios";
import { useEffect, useState } from "react";
import { Screen } from "../components/Screen";
import { Text } from "nitro-ui-renderer";

// This route exists only in the iOS bundle. On Android the same URL shows the not-found screen.
export const Route = createFileRoute("/ios-only")({
  screen: { title: "iOS only" },
  component: function IosOnly() {
    const [level, setLevel] = useState(0.2);
    useEffect(() => {
      const timer = setInterval(() => setLevel((value) => (value >= 1 ? 0 : value + 0.1)), 500);
      return () => clearInterval(timer);
    }, []);
    return (
      <Screen>
        <Text>A route file named `ios-only.ios.tsx` is built for iOS only.</Text>
        <Gauge value={level} label="Level" gaugeStyle="circular" />
      </Screen>
    );
  },
});
