---
"@flyck/updates": patch
---

New package: over-the-air JavaScript updates without the Expo runtime. A native module picks the newest verified bundle at launch, checks ed25519-signed manifests and SHA-256 hashes, and rolls back an update that never marks itself healthy. `flyck update publish` writes a static, Expo Updates–compatible manifest and assets directory.
