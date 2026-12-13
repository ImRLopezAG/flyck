---
"flyck": minor
---

`*.notification.tsx` joins `*.widget.tsx` and `*.task.ts` as a suffix file: the route tree skips it and `@flyck/notifications/plugin` collects it by id. A route file named `foo.notification.tsx` used to be the route `/foo/notification` and is no longer a route.
