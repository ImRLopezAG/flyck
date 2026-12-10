---
"flyck": patch
---

A navigation no longer re-renders the content of every mounted screen. Each native screen reads the route matches from a context of its own, so changes to the app layout above the navigators no longer reach other screens. A screen the router pops keeps its content until native finishes popping it, and committing an unchanged entry no longer notifies screens.
