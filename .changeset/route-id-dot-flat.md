---
"flyck": patch
---

Route ids now follow TanStack's dot-flat naming: `posts.$id` is `/posts/$id` and `posts.index` is `/posts/`, so platform-route scaffolds and slots under dot-named folders get the id the generator uses.
