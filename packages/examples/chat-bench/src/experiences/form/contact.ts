export const groups = ["Friends", "Family", "Work"] as const;

export interface Contact {
  name: string;
  email: string;
  group: (typeof groups)[number];
  favorite: boolean;
}

export function validateContact(draft: Contact) {
  const name = draft.name.trim();
  const email = draft.email.trim();
  const errors = {
    name: name ? undefined : "Enter a name.",
    email: /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(email) ? undefined : "Enter an email like alex@example.com.",
  };
  if (errors.name || errors.email) {
    return { valid: false, errors, first: errors.name ? "name" : "email" } as const;
  }
  return { valid: true, contact: { ...draft, name, email } } as const;
}
