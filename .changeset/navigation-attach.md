---
"flyck": patch
---

Pushed screens appear sooner on iOS. In apps that apply `patches/nitro-ui-navigation@0.6.0.patch`, a native stack now applies the screens of a React commit in the run loop's next block phase instead of on the main queue, behind the work already queued there. The stack still applies all of a commit's screen changes as one update, outside the commit.
