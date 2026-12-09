// Writes the benchmark's conversation: 10,000 made-up messages between "me" and Maya, as one JSON
// string in src/generated/messages.ts. The app parses that string on the phone at launch, the way it
// would read a local database: the build never sees the messages as data.
//
// The output is deterministic (seeded), so every install produces the same conversation.
// Run: bun scripts/generate-messages.ts
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const MESSAGE_COUNT = 10_000;
/** Photos shipped in public/photos, with their pixel sizes. A photo message carries its image's size. */
export const PHOTOS: readonly { file: string; width: number; height: number }[] = Array.from({ length: 12 }, (_, i) => {
  const [width, height] = [
    [720, 720],
    [720, 900],
    [720, 480],
  ][i % 3]!;
  return { file: `photo_${String(i + 1).padStart(2, "0")}.png`, width, height };
});

export type GeneratedMessage = {
  id: number;
  author: "me" | "them";
  timestamp: string;
  type: "text" | "photo" | "voice";
  text?: string;
  photo?: string;
  width?: number;
  height?: number;
  duration?: number;
};

/** mulberry32: a small, fast, seedable generator. */
function random(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SHORT = [
  "ok",
  "Sure 👍",
  "haha",
  "Sounds good",
  "On my way",
  "Yes!",
  "No way 😂",
  "Nice",
  "Got it",
  "Same",
  "Thanks!",
  "lol",
  "Totally",
  "Hmm",
  "Ok deal",
  "Good night 🌙",
  "Morning ☀️",
  "Wait what",
  "Perfect",
  "Love that",
  "5 min",
  "Almost there",
  "Agreed",
  "I'll check",
  "Maybe later?",
  "😴",
  "🎉🎉",
  "Not yet",
  "Of course",
  "Let me see",
];

const OPENERS = [
  "I just",
  "Did you",
  "We should",
  "I can't believe",
  "Remember when we",
  "My sister wants to",
  "The neighbours finally",
  "I think we could",
  "Tomorrow I'll",
  "Someone at work",
  "The bakery on the corner",
  "Our landlord",
  "I'm trying to",
  "Last night I",
  "The cat decided to",
];
const MIDDLES = [
  "found the old photo album",
  "book the cabin by the lake",
  "fix the bike before the weekend",
  "try that ramen place downtown",
  "repaint the kitchen in a lighter blue",
  "learn the chords for that song",
  "rearrange the whole living room",
  "plant tomatoes on the balcony",
  "binge the second season",
  "cancel the gym membership",
  "bake bread without a recipe",
  "sleep on the sofa again",
  "walk all the way to the harbour",
  "order way too many lemons",
  "start running before work",
];
const ENDINGS = [
  "and it was so worth it.",
  "but the weather is not helping.",
  "if you are free on Saturday.",
  "and honestly I regret nothing.",
  "so let me know what you think.",
  "and now I need a nap.",
  "before the prices go up again.",
  "which went better than expected.",
  "and everyone loved it!",
  "but only if it stops raining.",
  "and I already told your mum.",
  "while listening to that podcast.",
];
const EMOJI = ["", "", "", " 😅", " 🙌", " 🍜", " 🚲", " 🌧️", " ❤️", " 🤔", " 🎶", " 🌱"];
const CAPTIONS = [
  "Look at this view",
  "Guess where I am",
  "Tonight's sky 🌅",
  "Found this on the way home",
  "Not bad for a Tuesday",
  "Remember this place?",
  "The light was unreal",
  "Weekend mood",
];

function pick<T>(rand: () => number, items: readonly T[]): T {
  return items[Math.floor(rand() * items.length)]!;
}

function sentence(rand: () => number): string {
  return `${pick(rand, OPENERS)} ${pick(rand, MIDDLES)} ${pick(rand, ENDINGS)}${pick(rand, EMOJI)}`;
}

/** 40% short replies, 35% one sentence, 17% two or three, 8% several lines. */
function text(rand: () => number): string {
  const kind = rand();
  if (kind < 0.4) return pick(rand, SHORT);
  if (kind < 0.75) return sentence(rand);
  if (kind < 0.92) return Array.from({ length: 2 + Math.floor(rand() * 2) }, () => sentence(rand)).join(" ");
  return Array.from({ length: 2 + Math.floor(rand() * 4) }, () => sentence(rand)).join("\n");
}

/** Log-normal voice note length, median about 16 s, 1–300 s. */
function voiceSeconds(rand: () => number): number {
  const normal = Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
  return Math.min(300, Math.max(1, Math.round(16 * Math.exp(0.8 * normal))));
}

export function generateMessages(seed = 2026, count = MESSAGE_COUNT): GeneratedMessage[] {
  const rand = random(seed);
  const messages: GeneratedMessage[] = [];
  // Wall-clock times written with a Z, like a phone's local times. Nobody writes between midnight and 7am.
  let time = Date.UTC(2025, 2, 3, 8, 0, 0) / 1000;
  let author: "me" | "them" = "them";
  for (let id = 1; id <= count; id++) {
    const sameAuthor = id > 1 && rand() < 0.45;
    if (!sameAuthor && id > 1) author = author === "me" ? "them" : "me";
    const roll = rand();
    time += sameAuthor
      ? 2 + Math.floor(rand() * 40)
      : roll < 0.1
        ? 3600 * (2 + rand() * 6)
        : Math.floor(5 + 1800 * rand() * rand());
    const hour = Math.floor((time % 86400) / 3600);
    if (hour < 7) time = Math.floor(time / 86400) * 86400 + 7 * 3600 + Math.floor(rand() * 5400);
    time = Math.floor(time);
    const timestamp = new Date(time * 1000).toISOString().replace(".000Z", "Z");
    const type = rand();
    if (type < 0.8) {
      messages.push({ id, author, timestamp, type: "text", text: text(rand) });
    } else if (type < 0.92) {
      const photo = pick(rand, PHOTOS);
      const message: GeneratedMessage = {
        id,
        author,
        timestamp,
        type: "photo",
        photo: photo.file,
        width: photo.width,
        height: photo.height,
      };
      if (rand() < 0.3) message.text = pick(rand, CAPTIONS);
      messages.push(message);
    } else {
      messages.push({ id, author, timestamp, type: "voice", duration: voiceSeconds(rand) });
    }
  }
  return messages;
}

if (import.meta.main) {
  const root = join(import.meta.dir, "..");
  const json = JSON.stringify(generateMessages());
  mkdirSync(join(root, "src/generated"), { recursive: true });
  writeFileSync(
    join(root, "src/generated/messages.ts"),
    "// Generated by scripts/generate-messages.ts on install. Do not edit.\n" +
      "// The conversation as text: the app parses it on the phone at launch.\n" +
      `export const MESSAGES_JSON: string = ${JSON.stringify(json)};\n`,
  );
  console.log(`chat-bench: wrote ${MESSAGE_COUNT} messages (${(json.length / 1e6).toFixed(2)} MB of JSON)`);
}
