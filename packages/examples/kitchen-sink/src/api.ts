// A pretend backend: data lives in memory and every call takes a little while, like a network.

export interface Note {
  id: string;
  title: string;
  body: string;
}

export interface Track {
  id: string;
  title: string;
  artist: string;
}

const NOTES: Note[] = [
  { id: "1", title: "Groceries", body: "Oat milk, eggs, sourdough, six green apples." },
  { id: "2", title: "Trip ideas", body: "Lisbon in spring, the coast road, a night train north." },
  { id: "7", title: "Book club", body: "Finish chapters 4 to 9 before Thursday." },
  { id: "42", title: "The answer", body: "Life, the universe and everything." },
];

const QUEUE: Track[] = [
  { id: "t1", title: "Morning Light", artist: "The Sundays" },
  { id: "t2", title: "Night Drive", artist: "Glass Coast" },
  { id: "t3", title: "Slow Tide", artist: "Harbor" },
];

const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export async function fetchNotes(): Promise<Note[]> {
  await delay(200);
  return NOTES;
}

/** Resolves `undefined` for an unknown id, so the route can show its not-found screen. */
export async function fetchNote(id: string): Promise<Note | undefined> {
  // Note 7 is slow on purpose, so the detail screen shows its pending state first.
  await delay(id === "7" ? 1500 : 250);
  return NOTES.find((note) => note.id === id);
}

export async function fetchQueue(): Promise<Track[]> {
  await delay(150);
  return QUEUE;
}

export function addNote(title: string): Note {
  const note = { id: String(Date.now()), title, body: "" };
  NOTES.unshift(note);
  return note;
}
