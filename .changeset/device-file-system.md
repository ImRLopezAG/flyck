---
"@flyck/device": minor
---

A new device module, `@flyck/device/file-system`, works with files in the app's documents and cache directories: read and write text or bytes, append, list, `info`/`exists`, make directories, copy, move and delete. `download(url, to, { onProgress })` downloads natively with progress and cancel, and moves the file into place only once it is complete. Failures carry a `code` (`not-found`, `exists`, `http` with the `status`, `cancelled`, …). Like the other device modules, it is linked only into apps that import it.
