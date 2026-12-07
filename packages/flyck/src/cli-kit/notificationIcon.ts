let provider: ((root: string) => string | undefined) | undefined;
export const provideNotificationIcon = (next: (root: string) => string | undefined) => {
  provider = next;
};
export const notificationIcon = (root: string) => provider?.(root);
