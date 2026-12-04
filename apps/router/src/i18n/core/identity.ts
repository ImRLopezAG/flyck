import { sha512 } from "@noble/hashes/sha2.js";
import { utf8ToBytes } from "@noble/hashes/utils.js";
import type { ExtractedMessage, SourceRecord } from "./types";

/** Six Base64URL characters from SHA512(UTF8(text)); IDs, not security hashes. */
export function compactDigest(text: string): string {
  const bytes = sha512(utf8ToBytes(text));

  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

  // The first 36 bits encode exactly six characters, with no padding.
  let result = "";

  for (let bit = 0; bit < 36; bit += 6) {
    const offset = bit >> 3;
    const pair = (bytes[offset]! << 8) | bytes[offset + 1]!;
    result += alphabet[(pair >> (10 - (bit & 7))) & 63];
  }

  return result;
}

export function messageId(input: Pick<ExtractedMessage, "message" | "id">): string {
  if (input.id === undefined) return compactDigest(input.message);

  // JSON preserves lone UTF16 surrogates; Base64URL keeps use-intl keys flat.
  const encoded = btoa(Array.from(utf8ToBytes(JSON.stringify(input.id)), (byte) => String.fromCharCode(byte)).join(""))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");

  return `explicit_${encoded}`;
}

export interface IdentityCollision {
  readonly id: string;
  readonly explicitId?: string;
  /** Sorted distinct texts that claimed the id. */
  readonly messages: readonly string[];
  readonly locations: readonly string[];
}

export type CollectedMessage = Omit<SourceRecord, "state">;

type Mutable<T> = { -readonly [Key in keyof T]: T[Key] };

export interface CollectedMessages {
  readonly messages: Record<string, CollectedMessage>;
  readonly collisions: IdentityCollision[];
}

/** Groups extracted call sites by identity, aggregating sorted locations. */
export function collectSourceMessages(extracted: readonly ExtractedMessage[]): CollectedMessages {
  const groups = new Map<string, ExtractedMessage[]>();

  for (const item of extracted) {
    const id = messageId(item);
    const group = groups.get(id);

    if (group) group.push(item);
    else groups.set(id, [item]);
  }

  const messages: Record<string, CollectedMessage> = {};
  const collisions: IdentityCollision[] = [];

  for (const id of [...groups.keys()].sort()) {
    const items = groups.get(id)!.toSorted((a, b) => compare(a.location, b.location));

    const locations = [...new Set(items.map((item) => item.location))];
    const texts = [...new Set(items.map((item) => item.message))].sort(compare);
    const explicitId = items[0]!.id;

    if (texts.length > 1 || new Set(items.map((item) => item.id)).size > 1) {
      collisions.push({ id, explicitId, messages: texts, locations });
      continue;
    }

    const description = items.find((item) => item.description)?.description;
    const record: Mutable<CollectedMessage> = { message: texts[0]!, locations };

    if (explicitId !== undefined) record.explicitId = explicitId;

    if (description) record.description = description;
    messages[id] = record;
  }

  return { messages, collisions };
}

/** Locale-independent code-unit ordering for deterministic output. */
export const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
