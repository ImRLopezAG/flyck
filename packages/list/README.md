# @flyck/list

The native view behind `List` from `@flyck/ui`. Install it in apps that render a `List`:

```sh
bunx flyck add list
```

`List` keeps its import from `@flyck/ui`. With this package installed, it renders on flyck's own
native list (a `UICollectionView` on iOS, a `RecyclerView` on Android), which adds what Nitro UI
0.6.0's `ListView` lacks: exact item sizes, keeping the reading position when rows change above the
viewport, anchoring that yields to a drag, `scrollToOffset` and scroll metrics. Without it, `List`
falls back to Nitro UI's `ListView` and warns once in development.

It is a separate package so that apps without a list don't ship it: about 200 KiB of native code on
each platform (see `docs/research/list-binary-cost.md`). When Nitro UI ships these fixes, this
package goes away and `List` renders on Nitro UI's view again (`docs/upstream/nitro-ui-list.md`).
