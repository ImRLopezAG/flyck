// The local provider's sign-in rules, kept free of native modules so unit tests can run them.

export interface SignInOptions {
  phone: string;
  code: string;
}

/** The local provider's one-time code: any six digits pass. */
export const CODE_LENGTH = 6;

/** Why a sign-in was refused, for the sign-in screen. */
export class SignInError extends Error {
  constructor(readonly field: "phone" | "code") {
    super(field === "phone" ? "Enter a phone number with at least 7 digits." : "Enter the 6-digit code.");
    this.name = "SignInError";
  }
}

/** Digits only, so "+1 (555) 010-0100" and "15550100100" are the same account. */
export const phoneDigits = (phone: string) => phone.replace(/\D/g, "");

/** Checks the form the way the local provider does, before any request. */
export function validateSignIn({ phone, code }: SignInOptions): SignInError | undefined {
  if (phoneDigits(phone).length < 7) return new SignInError("phone");
  if (!new RegExp(`^\\d{${CODE_LENGTH}}$`).test(code.trim())) return new SignInError("code");
  return undefined;
}
