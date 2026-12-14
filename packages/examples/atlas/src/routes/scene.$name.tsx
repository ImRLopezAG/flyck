import { View, useSafeAreaInsets } from "nitro-ui-renderer";
import { createFileRoute, useIsFocused } from "flyck";
import { Fixture, samples, Sample, scenes } from "../generated/registry-lab/lab";
import { Copy } from "../generated/registry-lab/ai-common";
import { useResolvedTheme } from "../generated/registry-lab/theme";

export const Route = createFileRoute("/scene/$name")({
  screen: ({ params }) => ({ title: params.name.charAt(0).toUpperCase() + params.name.slice(1).replace("-", " ") }),
  component: Scene,
});

function Scene(): React.JSX.Element | null {
  const { name } = Route.useParams();
  const { mode, palette } = useResolvedTheme();
  const sample = samples.find((item) => item === name);
  const scene = scenes.find((item) => item === name);
  const safe = useSafeAreaInsets();
  // A native picker must not cover a different scene opened by deep link.
  if (!useIsFocused()) return null;
  return (
    <View layout={{ flex: 1, paddingTop: safe.top, paddingBottom: safe.bottom }}>
      {sample ? (
        <Sample name={sample} />
      ) : scene ? (
        <Fixture scene={scene} mode={mode} palette={palette} />
      ) : (
        <Copy>Unknown scene</Copy>
      )}
    </View>
  );
}
