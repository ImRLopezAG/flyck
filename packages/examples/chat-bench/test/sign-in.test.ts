/// <reference types="bun" />
import { describe, expect, it } from "bun:test";
import { phoneDigits, validateSignIn } from "../src/lib/sign-in";

describe("local sign-in", () => {
  it("accepts a phone number of 7+ digits and a 6-digit code", () => {
    expect(validateSignIn({ phone: "+1 (555) 010-0100", code: "123456" })).toBeUndefined();
    expect(validateSignIn({ phone: "5550100", code: " 000000 " })).toBeUndefined();
  });
  it("names the field that is wrong", () => {
    expect(validateSignIn({ phone: "555", code: "123456" })?.field).toBe("phone");
    expect(validateSignIn({ phone: "5550100100", code: "12345" })?.field).toBe("code");
    expect(validateSignIn({ phone: "5550100100", code: "12a456" })?.field).toBe("code");
  });
  it("keys accounts by digits only", () => {
    expect(phoneDigits("+1 555-0100")).toBe("15550100");
  });
});
