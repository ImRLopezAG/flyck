// The app's made-up people, chats, calls, status updates and communities. Every name here is
// invented for the example; the avatars are the generated landscapes in public/photos.
import { photos } from "./assets";

export type Avatar = (typeof photos)[string];

export interface Person {
  id: string;
  name: string;
  phone: string;
  about: string;
  avatar: Avatar;
  /** Has posted a status update today: drawn with a ring around the avatar. */
  hasUpdate: boolean;
}

export interface ChatSummary {
  id: string;
  kind: "direct" | "group";
  title: string;
  avatar: Avatar;
  /** The people in it; a direct chat has one. */
  members: readonly string[];
  /** The newest message, as the list previews it. */
  last: { author: string; type: "text" | "photo" | "voice"; text: string; ticks: "sent" | "read" | "none" };
  /** Minutes before launch the newest message arrived. */
  minutesAgo: number;
  /** When the user sent the newest message, in milliseconds since the epoch, once they send one. */
  lastAt?: number;
  /** The stored id of the newest message, when the user sent it. */
  lastId?: string;
  unread: number;
  mentioned: boolean;
  pinned: boolean;
  favorite: boolean;
  archived: boolean;
  /** The 10,000-message benchmark conversation. */
  benchmark?: true;
}

const avatarAt = (index: number) => photos[`photo_${String((index % 12) + 1).padStart(2, "0")}.png`]!;

const NAMES = [
  ["maya", "Maya Torres", "Climbing, coffee, and very long voice notes."],
  ["ilya", "Ilya Brandt", "Out of office until Monday."],
  ["noor", "Noor Haddad", "Available"],
  ["teo", "Teo Lindqvist", "At the gym"],
  ["ama", "Ama Mensah", "Busy"],
  ["rafa", "Rafael Quiroga", "Hey there! I'm using Flyck Chat."],
  ["june", "June Park", "Urgent calls only"],
  ["omar", "Omar Faruk", "Sleeping"],
  ["lena", "Lena Vogt", "In a meeting"],
  ["kai", "Kai Nakamura", "Battery about to die"],
] as const;

/** The people with a status update today that isn't hidden; app/modules/store/updates.ts has their stories. */
const POSTING = new Set(["maya", "teo", "june", "kai", "noor", "rafa"]);

export const PEOPLE: readonly Person[] = NAMES.map(([id, name, about], index) => ({
  id,
  name,
  about,
  phone: `+1 555 01${String(index).padStart(2, "0")} ${String(1000 + index * 137).slice(0, 4)}`,
  avatar: avatarAt(index + 4),
  hasUpdate: POSTING.has(id),
}));

export const person = (id: string) => PEOPLE.find((entry) => entry.id === id);

/** The signed-in user. */
export const ME = {
  name: "Sam Rivera",
  username: "samrivera",
  about: "Building things with flyck",
  avatar: avatarAt(0),
  /** More usernames on the same account, listed in the usernames sheet. */
  otherUsernames: ["sam.builds", "rivera.trails"],
  /** Another account on this device, for the account switcher. */
  otherAccounts: [{ name: "Sam (Work)", username: "sam.at.work", avatar: avatarAt(5) }],
};

/** The chats, newest first by default. The first is the benchmark conversation. */
export const CHATS: readonly ChatSummary[] = [
  {
    id: "maya",
    kind: "direct",
    title: "Maya Torres",
    avatar: person("maya")!.avatar,
    members: ["maya"],
    last: { author: "maya", type: "text", text: "See you there!", ticks: "none" },
    minutesAgo: 2,
    unread: 3,
    mentioned: false,
    pinned: true,
    favorite: true,
    archived: false,
    benchmark: true,
  },
  {
    id: "climbing",
    kind: "group",
    title: "Saturday Climbing",
    avatar: avatarAt(1),
    members: ["teo", "ama", "maya", "kai"],
    last: { author: "teo", type: "text", text: "Who's bringing the rope?", ticks: "none" },
    minutesAgo: 38,
    unread: 127,
    mentioned: true,
    pinned: true,
    favorite: false,
    archived: false,
  },
  {
    id: "ilya",
    kind: "direct",
    title: "Ilya Brandt",
    avatar: person("ilya")!.avatar,
    members: ["ilya"],
    last: { author: "me", type: "text", text: "Sounds good, talk Monday", ticks: "read" },
    minutesAgo: 95,
    unread: 0,
    mentioned: false,
    pinned: false,
    favorite: true,
    archived: false,
  },
  {
    id: "family",
    kind: "group",
    title: "Family",
    avatar: avatarAt(2),
    members: ["june", "omar"],
    last: { author: "june", type: "photo", text: "Photo", ticks: "none" },
    minutesAgo: 60 * 20,
    unread: 4,
    mentioned: false,
    pinned: false,
    favorite: false,
    archived: false,
  },
  {
    id: "noor",
    kind: "direct",
    title: "Noor Haddad",
    avatar: person("noor")!.avatar,
    members: ["noor"],
    last: { author: "noor", type: "voice", text: "0:41", ticks: "none" },
    minutesAgo: 60 * 30,
    unread: 0,
    mentioned: false,
    pinned: false,
    favorite: false,
    archived: false,
  },
  {
    id: "book-club",
    kind: "group",
    title: "Book Club",
    avatar: avatarAt(3),
    members: ["lena", "rafa", "noor"],
    last: { author: "me", type: "text", text: "Chapter 7 was wild", ticks: "sent" },
    minutesAgo: 60 * 50,
    unread: 0,
    mentioned: false,
    pinned: false,
    favorite: false,
    archived: false,
  },
  {
    id: "rafa",
    kind: "direct",
    title: "Rafael Quiroga",
    avatar: person("rafa")!.avatar,
    members: ["rafa"],
    last: { author: "rafa", type: "text", text: "Thanks for the photos 🙏", ticks: "none" },
    minutesAgo: 60 * 24 * 4,
    unread: 0,
    mentioned: false,
    pinned: false,
    favorite: false,
    archived: false,
  },
  {
    id: "lena",
    kind: "direct",
    title: "Lena Vogt",
    avatar: person("lena")!.avatar,
    members: ["lena"],
    last: { author: "me", type: "photo", text: "Photo", ticks: "read" },
    minutesAgo: 60 * 24 * 9,
    unread: 0,
    mentioned: false,
    pinned: false,
    favorite: false,
    archived: true,
  },
];

export const BENCHMARK_CHAT_ID = "maya";

export interface CallEntry {
  id: string;
  personId: string;
  direction: "incoming" | "outgoing" | "missed";
  video: boolean;
  minutesAgo: number;
  durationSeconds: number;
}

export const CALLS: readonly CallEntry[] = [
  { id: "call-1", personId: "maya", direction: "outgoing", video: true, minutesAgo: 60 * 3, durationSeconds: 754 },
  { id: "call-2", personId: "teo", direction: "missed", video: false, minutesAgo: 60 * 26, durationSeconds: 0 },
  { id: "call-3", personId: "ilya", direction: "incoming", video: false, minutesAgo: 60 * 50, durationSeconds: 191 },
  { id: "call-4", personId: "june", direction: "missed", video: true, minutesAgo: 60 * 75, durationSeconds: 0 },
  { id: "call-5", personId: "noor", direction: "outgoing", video: false, minutesAgo: 60 * 24 * 6, durationSeconds: 63 },
  {
    id: "call-6",
    personId: "omar",
    direction: "incoming",
    video: false,
    minutesAgo: 60 * 24 * 12,
    durationSeconds: 402,
  },
];

export const FAVORITE_CONTACTS = ["maya", "ilya", "noor"] as const;

export interface Community {
  id: string;
  name: string;
  groups: readonly string[];
  avatar: Avatar;
}

export const COMMUNITIES: readonly Community[] = [
  {
    id: "neighbours",
    name: "Elm Street Neighbours",
    groups: ["Announcements", "Garden swap", "Lost & found"],
    avatar: avatarAt(6),
  },
  {
    id: "climbers",
    name: "City Climbers",
    groups: ["Announcements", "Saturday Climbing", "Gear market"],
    avatar: avatarAt(7),
  },
];
