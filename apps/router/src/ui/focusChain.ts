import { createContext } from "react";

/** A field the chain can move focus to. */
export interface Focusable {
  /** Returns whether the field took focus. */
  focus(): boolean;
}

/** The text fields of one screen, in the order they mounted. */
export interface FocusChain {
  /** Adds a field at the end; returns a function that removes it. */
  register(field: Focusable): () => void;
  /** Focuses the first field after `field` that takes focus; returns whether one did. */
  next(field: Focusable): boolean;
}

export function createFocusChain(): FocusChain {
  const fields: Focusable[] = [];
  return {
    register(field) {
      fields.push(field);
      return () => {
        const index = fields.indexOf(field);
        if (index !== -1) fields.splice(index, 1);
      };
    },
    next(field) {
      const start = fields.indexOf(field);
      if (start === -1) return false;
      for (const candidate of fields.slice(start + 1)) {
        if (candidate.focus()) return true;
      }
      return false;
    },
  };
}

/** Fields outside a nitro-router screen share one chain. */
const appChain = createFocusChain();

/** The focus chain of the screen a field renders in. */
export const FocusChainContext = createContext<FocusChain>(appChain);
