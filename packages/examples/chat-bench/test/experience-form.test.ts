import { expect, test } from "bun:test";
import { validateContact, type Contact } from "../src/experiences/form/contact";

const contact: Contact = { name: " Zoë Díaz ", email: " zoe+flyck@example.co.uk ", group: "Work", favorite: true };

test("reports both missing fields and focuses name first", () => {
  expect(validateContact({ ...contact, name: "  ", email: "" })).toMatchObject({
    valid: false,
    first: "name",
    errors: { name: expect.any(String), email: expect.any(String) },
  });
});

test("targets email once name is valid", () => {
  for (const email of ["alex", "a b@example.com", "@example.com", "a@b", "a@@b.com", "a@b..com"]) {
    expect(validateContact({ ...contact, email })).toMatchObject({ valid: false, first: "email" });
  }
});

test("trims accepted details and preserves group and favorite without editing the draft", () => {
  expect(validateContact(contact)).toEqual({
    valid: true,
    contact: { ...contact, name: "Zoë Díaz", email: "zoe+flyck@example.co.uk" },
  });
  expect(contact.name).toBe(" Zoë Díaz ");
});
