import { createRootRoute, Link, Outlet } from "flyck";
import { View } from "nitro-ui-renderer";
import { Text } from "../components/Text";
import { BundledImagesProvider } from "../screens/ImagesScreen";

export const Route = createRootRoute({
  // Upstream decodes the bundled gallery once, above every screen, so the image detail opens at once.
  component: () => (
    <BundledImagesProvider>
      <Outlet />
    </BundledImagesProvider>
  ),
  notFoundComponent: () => (
    <View layout={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 12 }}>
      <Text fontSize={20}>Nothing here</Text>
      <Link to="/examples">
        <Text color="#2f7cf6">Back to the examples</Text>
      </Link>
    </View>
  ),
});
