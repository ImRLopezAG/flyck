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

/** Who does what: each opener asks for one verb form, so every sentence agrees. */
type VerbForm = "base" | "past" | "third";
export const OPENERS: readonly { text: string; form: VerbForm }[] = [
  { text: "I just", form: "past" },
  { text: "You should", form: "base" },
  { text: "We should", form: "base" },
  { text: "I can't believe we", form: "past" },
  { text: "Remember when we", form: "past" },
  { text: "My sister wants to", form: "base" },
  { text: "The neighbours finally", form: "past" },
  { text: "I think we could", form: "base" },
  { text: "Tomorrow I'll", form: "base" },
  { text: "Someone at work", form: "past" },
  { text: "My brother always", form: "third" },
  { text: "Our landlord finally", form: "past" },
  { text: "I'm trying to", form: "base" },
  { text: "Last night I", form: "past" },
  { text: "Maya never", form: "third" },
];
/** Verb phrases as [base, past, third person]. */
export const ACTIONS: readonly (readonly [string, string, string])[] = [
  ["find the old photo album", "found the old photo album", "finds the old photo album"],
  ["book the cabin by the lake", "booked the cabin by the lake", "books the cabin by the lake"],
  ["fix the bike before the weekend", "fixed the bike before the weekend", "fixes the bike before the weekend"],
  ["try that ramen place downtown", "tried that ramen place downtown", "tries that ramen place downtown"],
  [
    "repaint the kitchen in a lighter blue",
    "repainted the kitchen in a lighter blue",
    "repaints the kitchen in a lighter blue",
  ],
  ["learn the chords for that song", "learned the chords for that song", "learns the chords for that song"],
  ["rearrange the whole living room", "rearranged the whole living room", "rearranges the whole living room"],
  ["plant tomatoes on the balcony", "planted tomatoes on the balcony", "plants tomatoes on the balcony"],
  ["binge the second season", "binged the second season", "binges the second season"],
  ["cancel the gym membership", "cancelled the gym membership", "cancels the gym membership"],
  ["bake bread without a recipe", "baked bread without a recipe", "bakes bread without a recipe"],
  ["sleep on the sofa again", "slept on the sofa again", "sleeps on the sofa again"],
  ["walk all the way to the harbour", "walked all the way to the harbour", "walks all the way to the harbour"],
  ["order way too many lemons", "ordered way too many lemons", "orders way too many lemons"],
  ["start running before work", "started running before work", "starts running before work"],
];
const FORM_INDEX: Record<VerbForm, 0 | 1 | 2> = { base: 0, past: 1, third: 2 };
/** Endings for something that happened, and for something planned or usual. */
const PAST_ENDINGS = [
  "and it was so worth it.",
  "and honestly I regret nothing.",
  "which went better than expected.",
  "and everyone loved it!",
  "and now I need a nap.",
  "while listening to that podcast.",
];
const OTHER_ENDINGS = [
  "if you are free on Saturday.",
  "but only if it stops raining.",
  "before the prices go up again.",
  "so let me know what you think.",
  "while listening to that podcast.",
  "but the weather is not helping.",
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
  const opener = pick(rand, OPENERS);
  const action = pick(rand, ACTIONS)[FORM_INDEX[opener.form]];
  const ending = pick(rand, opener.form === "past" ? PAST_ENDINGS : OTHER_ENDINGS);
  return `${opener.text} ${action} ${ending}${pick(rand, EMOJI)}`;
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

const SNIPPETS = ["git pull", "npm test", "ls -la", "brew update", "cd ~/photos", "TODO.md"];
const LINKS = [
  "https://example.org/trail-map",
  "https://example.com/menu",
  "www.example.net/tickets",
  "https://example.org/recipes/pasta",
];

/**
 * Messengers' formatting on about one text in nine: *bold*, _italic_, ~strikethrough~, `code` and
 * links. Picked by the message's id, after the text is written, so the seeded draws (and with them
 * the grammar, times and mix) stay what they were.
 */
export function formatted(id: number, text: string): string {
  if (id % 9 !== 4) return text;
  switch (Math.floor(id / 9) % 6) {
    case 0:
      return `*${text}*`;
    case 1:
      return `_${text}_`;
    case 2:
      return `${text} ~maybe~ *for sure*`;
    case 3:
      return `${text}, run \`${SNIPPETS[id % SNIPPETS.length]}\` first`;
    case 4:
      return `${text} ${LINKS[id % LINKS.length]}`;
    default:
      return `${text}\n_details:_ ${LINKS[(id + 1) % LINKS.length]}`;
  }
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
      messages.push({ id, author, timestamp, type: "text", text: formatted(id, text(rand)) });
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
