import { useRef, type ReactNode } from "react";
import { View } from "nitro-ui-renderer";
import { Video, type VideoRef } from "../src/index";

/** Native harness. Let the host supply its own accessible button and result reporter. */
export function PiPProbe({
  uri,
  enabled,
  controls,
  button,
  report,
}: {
  uri: string;
  enabled: boolean;
  controls: boolean;
  button: (press: () => void) => ReactNode;
  report: (supported: boolean, requested: boolean, position: number) => void;
}) {
  const player = useRef<VideoRef>(null);
  return (
    <View>
      <Video
        source={uri}
        ref={player}
        autoplay
        controls={controls}
        pictureInPicture={enabled}
        layout={{ height: 220 }}
      />
      {button(() => {
        const video = player.current;
        if (video) report(video.pictureInPictureSupported, video.enterPictureInPicture(), video.currentTime);
      })}
    </View>
  );
}
