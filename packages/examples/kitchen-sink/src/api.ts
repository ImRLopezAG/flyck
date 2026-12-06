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
  { id: "3", title: "Gift list", body: "A scarf for Sam, seeds for Grandpa, the blue mug for Jo." },
  { id: "4", title: "Recipes to try", body: "Shakshuka, miso soup, lemon olive oil cake." },
  { id: "5", title: "Workout", body: "Run Tuesday and Friday, swim on the weekend." },
  { id: "6", title: "Garden", body: "Plant the tomatoes after the last frost." },
  { id: "8", title: "Podcasts", body: "Catch up on the history series, episodes 12 to 15." },
  { id: "9", title: "Movies", body: "The one with the lighthouse, and the documentary about bees." },
  { id: "10", title: "Car", body: "Oil change due in March, check the tyre pressure." },
  { id: "11", title: "Home", body: "Fix the hallway light, paint the back door." },
  { id: "12", title: "Reading list", body: "Three essays, one long novel, a book of poems." },
  { id: "13", title: "Passwords to rotate", body: "Email, bank and the router, by the end of the month." },
  { id: "14", title: "Weekend", body: "Farmers market, the long walk, dinner with friends." },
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
