/**
 * What the running app does on its own. Device harnesses turn these off, so no prompt or
 * simulated message interrupts a test (see __tests__/app.ts).
 */
export const appRuntime = {
  /** Asks for notification permission and usage-data consent after sign-in. */
  prompts: true,
  /** Messages arrive in other chats now and then, with notifications. */
  simulateIncoming: true,
};
