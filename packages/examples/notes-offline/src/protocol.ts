/** A note as the mock sync server stores it: every field the app keeps, without local bookkeeping. */
export interface WireNote {
  id: string;
  title: string;
  body: string;
  createdAt: number;
  updatedAt: number;
  /** Set when the note is deleted; the server keeps the row so the delete reaches other installs. */
  deletedAt: number | null;
}

export interface PushRequest {
  notes: WireNote[];
}

export interface PullResponse {
  /** Pass this back as `since` on the next pull. */
  cursor: number;
  notes: WireNote[];
}

/** The default address of the mock sync server from `bun run server`. */
export const DEFAULT_SERVER_URL = "http://localhost:8788";
