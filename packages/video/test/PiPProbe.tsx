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
  changed,
}: {
  uri: string;
  enabled: boolean;
  controls: boolean;
  button: (press: () => void) => ReactNode;
  report: (supported: boolean, requested: boolean, position: number) => void;
  /** Logs each Picture in Picture change with the position then, to check playback carried on. */
  changed?: (active: boolean, position: number) => void;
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
        onPictureInPictureChange={(active) => changed?.(active, player.current?.currentTime ?? 0)}
      />
      {button(() => {
        const video = player.current;
        if (video) report(video.pictureInPictureSupported, video.enterPictureInPicture(), video.currentTime);
      })}
    </View>
  );
}
