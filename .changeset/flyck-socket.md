---
"flyck": minor
---

A new `flyck/socket` entry adds a WebSocket that keeps itself connected: `createSocket(url)` outside React and `useSocket(url)` in a component. After a drop it retries with a growing delay (1 s to 30 s), reconnects at once when the app returns to the foreground or the network comes back, and stops retrying in the background. It is built on Nitro UI's `nitro-networking` socket, so it adds no native code. The network status hook stays `useNetwork` from `flyck/state`; a new Networking guide covers both.
