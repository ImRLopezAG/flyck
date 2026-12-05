import { QueryClient, queryOptions } from "@tanstack/react-query";
import { fetchNote, fetchNotes, fetchQueue } from "./api";

/** One cache for the app; route loaders warm it and screens read from it. */
export const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000 } },
});

export const notesQuery = queryOptions({ queryKey: ["notes"], queryFn: fetchNotes });

export const noteQuery = (id: string) => queryOptions({ queryKey: ["notes", id], queryFn: () => fetchNote(id) });

export const queueQuery = queryOptions({ queryKey: ["queue"], queryFn: fetchQueue });
