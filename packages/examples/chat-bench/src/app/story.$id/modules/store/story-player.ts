/** How long each picture of a status shows before the next. */
export const STORY_MS = 5000;

/** What the open status viewer can be told to do; tests drive it through `storyPlayer`. */
export interface StoryControls {
  /** The picture showing, from 0. */
  index(): number;
  next(): void;
  previous(): void;
  pause(): void;
  resume(): void;
  paused(): boolean;
  start(): void;
  stop(): void;
}

/** The status viewer on screen, if one is. */
export const storyPlayer: { current: StoryControls | undefined } = { current: undefined };
