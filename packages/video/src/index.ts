/**
 * A video player view with native controls.
 *
 * ```tsx
 * import { Video, type VideoRef } from "@flyck/video";
 *
 * const player = useRef<VideoRef>(null);
 * <Video ref={player} source="https://example.com/clip.mp4" controls layout={{ height: 220 }} />;
 * await player.current?.seek(30);
 * ```
 */
export { resolveVideoSource, Video } from "./Video";
export type {
  VideoContentFit,
  VideoProgressEvent,
  VideoProps,
  VideoRef,
  VideoSource,
  VideoStatus,
  VideoStatusEvent,
} from "./Video";
