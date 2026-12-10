---
"@flyck/style": patch
---

Logical spacing classes (`ms-*`, `me-*`, `ps-*`, `pe-*`, including `ms-auto`) now map to native props, `!important` declarations take precedence, a later `transition` shorthand sets the duration, and `space-*`/`divide-*` warn instead of vanishing. Transition keys missing at mount now animate, root variables set at runtime reach every dynamic view, static classes merge with a spread's `layout` and `style`, and Styled keeps its ref, description and published variables stable. Tailwind watch rebuilds no longer recompile and rescan the whole app.
