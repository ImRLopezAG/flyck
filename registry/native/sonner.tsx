import { toast as enqueue, useToast, type ToastProps } from "./toast";

type Options = Omit<ToastProps, "title" | "variant">;

// Reuse the existing queue, action buttons, accessibility announcements and timers.
function sonner(push: (props: ToastProps) => string, dismiss: (id: string) => void) {
  return Object.assign((title: string, options?: Options) => push({ ...options, title }), {
    error: (title: string, options?: Options) => push({ ...options, title, variant: "destructive" }),
    success: (title: string, options?: Options) => push({ ...options, title: `✓ ${title}` }),
    dismiss,
  });
}
export const toast = sonner(enqueue, enqueue.dismiss);

export function useSonner() {
  const { toast, dismiss } = useToast();
  return sonner(toast, dismiss);
}
