// Status updates and channels for the Updates tab, as a store. Every name, caption and place is
// invented for the example; the pictures are the generated landscapes in public/photos.
import { createStore, useSelector } from "flyck/store";
import { photos } from "../../../lib/assets";
import { PEOPLE, type Avatar } from "../../../lib/directory";

const photoAt = (index: number) => photos[`photo_${String((index % 12) + 1).padStart(2, "0")}.png`]!;

/** One picture in a person's status. */
export interface StoryItem {
  id: string;
  photo: Avatar;
  /** Minutes before now it was posted. */
  minutesAgo: number;
  caption?: string;
  /** A made-up place, shown as a sticker. */
  location?: string;
}

/** A person's status: their stories, oldest first, as the viewer plays them. */
export interface Status {
  personId: string;
  items: readonly StoryItem[];
}

const CAPTIONS = ["Golden hour again", "Made it to the top!", "Sunday reset", undefined, "New trail, who's in?"];
const PLACES = ["Pine Hollow", undefined, "Lake Morrow", undefined, "Cedar Point"];

/** Who has posted, and how many stories each: some one, some several, so the rings vary. */
const POSTERS: readonly (readonly [string, number])[] = [
  ["maya", 3],
  ["teo", 1],
  ["june", 2],
  ["kai", 4],
  ["noor", 1],
  ["rafa", 2],
  ["omar", 1],
  ["lena", 2],
];

export const STATUSES: readonly Status[] = POSTERS.map(([personId, count], person) => ({
  personId,
  items: Array.from({ length: count }, (_, index) => ({
    id: `${personId}-${index + 1}`,
    photo: photoAt(person * 3 + index + 1),
    // The newest is last; each poster's newest is a little older than the previous poster's.
    minutesAgo: 12 + person * 35 + (count - 1 - index) * 20,
    ...(CAPTIONS[(person + index) % CAPTIONS.length] === undefined
      ? {}
      : { caption: CAPTIONS[(person + index) % CAPTIONS.length]! }),
    ...(PLACES[(person + index) % PLACES.length] === undefined
      ? {}
      : { location: PLACES[(person + index) % PLACES.length]! }),
  })),
}));

/** The signed-in user's own status: one picture, posted five hours ago. */
export const MY_STATUS: Status = {
  personId: "me",
  items: [{ id: "me-1", photo: photoAt(6), minutesAgo: 5 * 60, caption: "Weekend plans", location: "Harbor Lane" }],
};

/** A channel the app suggests following. */
export interface ChannelSuggestion {
  id: string;
  name: string;
  followers: number;
  verified: boolean;
  avatar: Avatar;
}

export const CHANNEL_SUGGESTIONS: readonly ChannelSuggestion[] = [
  { id: "trail-news", name: "Trail News", followers: 12_400, verified: true, avatar: photoAt(8) },
  { id: "daily-landscape", name: "Daily Landscape", followers: 48_100, verified: true, avatar: photoAt(9) },
  { id: "night-sky", name: "Night Sky Notes", followers: 3_250, verified: false, avatar: photoAt(10) },
  { id: "kitchen-lab", name: "Kitchen Lab", followers: 1_200_000, verified: true, avatar: photoAt(11) },
];

/** People whose updates the user hid; they show under Hidden updates. */
export const HIDDEN_BY_DEFAULT = ["omar", "lena"] as const;

export type UpdatesGroup = "recent" | "viewed" | "hidden" | "channels";

export interface UpdatesState {
  /** The ids of the stories the user has watched. */
  seen: Record<string, true>;
  liked: Record<string, true>;
  hidden: readonly string[];
  following: Record<string, true>;
  dismissed: Record<string, true>;
  /** Which groups are open. */
  open: Record<UpdatesGroup, boolean>;
}

const initialState = (): UpdatesState => ({
  // A few stories start watched, so Viewed updates has rows from the first launch.
  seen: { "noor-1": true, "rafa-1": true, "rafa-2": true, "june-1": true },
  liked: {},
  hidden: [...HIDDEN_BY_DEFAULT],
  following: {},
  dismissed: {},
  open: { recent: true, viewed: true, hidden: false, channels: true },
});

export const updatesStore = createStore<UpdatesState>(initialState());

export const resetUpdates = () => updatesStore.setState(() => initialState());

export const statusOf = (personId: string): Status | undefined =>
  personId === "me" ? MY_STATUS : STATUSES.find((status) => status.personId === personId);

/** True when every story in the status has been watched. */
export const allSeen = (status: Status, seen: UpdatesState["seen"]) => status.items.every((item) => seen[item.id]);

export function markSeen(itemId: string) {
  if (updatesStore.state.seen[itemId]) return;
  updatesStore.setState((state) => ({ ...state, seen: { ...state.seen, [itemId]: true } }));
}

export function toggleLike(itemId: string) {
  updatesStore.setState((state) => {
    const liked = { ...state.liked };
    if (liked[itemId]) delete liked[itemId];
    else liked[itemId] = true;
    return { ...state, liked };
  });
}

export function setGroupOpen(group: UpdatesGroup, open: boolean) {
  updatesStore.setState((state) => ({ ...state, open: { ...state.open, [group]: open } }));
}

export function toggleFollow(channelId: string) {
  updatesStore.setState((state) => {
    const following = { ...state.following };
    if (following[channelId]) delete following[channelId];
    else following[channelId] = true;
    return { ...state, following };
  });
}

export function dismissSuggestion(channelId: string) {
  updatesStore.setState((state) => ({ ...state, dismissed: { ...state.dismissed, [channelId]: true } }));
}

/** The people in each status group, newest first. */
export interface StatusGroups {
  recent: readonly string[];
  viewed: readonly string[];
  hidden: readonly string[];
}

const sameList = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((value, index) => value === b[index]);

/** Splits the statuses into Recent (something unwatched), Viewed and Hidden. */
export function groupStatuses(state: UpdatesState): StatusGroups {
  const recent: string[] = [];
  const viewed: string[] = [];
  const hidden: string[] = [];
  for (const status of STATUSES) {
    if (state.hidden.includes(status.personId)) hidden.push(status.personId);
    else if (allSeen(status, state.seen)) viewed.push(status.personId);
    else recent.push(status.personId);
  }
  return { recent, viewed, hidden };
}

/** The status groups; re-renders only when someone moves between groups. */
export function useStatusGroups(): StatusGroups {
  return useSelector(updatesStore, groupStatuses, {
    compare: (a, b) => sameList(a.recent, b.recent) && sameList(a.viewed, b.viewed) && sameList(a.hidden, b.hidden),
  });
}

/** One status's rings: `true` for each watched story. Re-renders only that row. */
export function useSeenSegments(personId: string): readonly boolean[] {
  return useSelector(
    updatesStore,
    (state) => (statusOf(personId)?.items ?? []).map((item) => state.seen[item.id] === true),
    { compare: (a, b) => a.length === b.length && a.every((value, index) => value === b[index]) },
  );
}

export const useUpdates = <S>(select: (state: UpdatesState) => S): S => useSelector(updatesStore, select);

/** "12.4K followers"-style counts. */
export function followerCount(count: number): string {
  if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(count % 1_000_000 === 0 ? 0 : 1)}M`;
  if (count >= 1_000) return `${(count / 1_000).toFixed(count % 1_000 === 0 ? 0 : 1)}K`;
  return String(count);
}

/** The people the statuses belong to, for names and avatars. */
export const statusPeople = new Map(PEOPLE.map((entry) => [entry.id, entry]));
