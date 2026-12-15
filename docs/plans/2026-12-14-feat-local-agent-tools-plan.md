---
title: Local Flyck agent tools and cited documentation answers
type: feat
date: 2026-12-14
status: active
---

# Local Flyck agent tools and cited documentation answers

The alpha rollout calls for framework-aware answers without giving an agent shell access. Use the installed Flyck version and the existing Fumadocs content as sources. Keep runtime entry points independent of Node tooling.

1. Expose a local stdio server under flyck/mcp and flyck ai. Bind inspection to the launch project, extract allowlisted framework metadata and route conventions, and derive diagnostics and reusable context. Never evaluate project configuration, follow escaping links, expose arbitrary files, or run user commands. Exercise protocol errors and CLI output with temporary projects.
2. Add interactive questions to the docs using the site's Markdown. Cite matching pages, handle missing evidence and render untrusted text safely. Keep remote inference opt-in with clear disclosure. Ship installable Codex and Claude Code instructions. Test retrieval, citations and hostile inputs.
3. Verify packaged docs access, exports, setup instructions and skill examples against the CLI. Run focused checks and add a changeset. Leave migration and doctor changes to the sibling PR.

Review the changes together against the rollout branch. Check that diagnostics never corrupt stdout framing and that asking a local question needs no credentials. A revert removes only additive tooling and docs.
