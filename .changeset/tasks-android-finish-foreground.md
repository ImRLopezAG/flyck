---
"@flyck/tasks": patch
---

On Android `finishInBackground` no longer enqueues expedited WorkManager work while the app is in the foreground; it is enqueued only if the app is backgrounded before the work ends.
