import { useEffect, useState } from "react";
import { useTheme } from "nitro-router";
import { Image, View } from "nitro-ui-renderer";
import { ImageFactory, type Image as NativeImage } from "nitro-ui-renderer/hybrids";

/** The chosen profile photo as a circle, or an empty circle before one is chosen. */
export function Avatar({ uri, size = 40 }: { uri: string; size?: number }) {
  const { colors } = useTheme();
  const [image, setImage] = useState<NativeImage | undefined>();
  useEffect(() => {
    setImage(undefined);
    if (uri === "") return;
    let current = true;
    void ImageFactory.loadFromFileAsync(uri.replace(/^file:\/\//, "")).then((loaded) => {
      if (current) setImage(loaded);
    });
    return () => {
      current = false;
    };
  }, [uri]);
  return (
    <View
      layout={{ width: size, height: size, overflow: "hidden" }}
      style={{ background: colors.border, cornerRadius: size / 2 }}
    >
      {image === undefined ? null : <Image image={image} resizeMode="cover" layout={{ width: size, height: size }} />}
    </View>
  );
}
