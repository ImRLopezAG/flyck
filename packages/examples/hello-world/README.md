# hello-world

The create-flyck starter with no features added: one screen, `flyck`, `@flyck/ui` and `@flyck/style`.
It is the size floor for a Flyck app. Measure it with:

```sh
bunx flyck release android --unsigned --report-size   # .aab, with per-ABI download size
bunx flyck release ios --unsigned --report-size       # .xcarchive
bunx flyck size                                       # the newest artifact in dist/release/
```

See `docs/research/app-size.md` for the numbers and what makes them up.
