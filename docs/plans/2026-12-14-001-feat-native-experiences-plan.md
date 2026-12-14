---
title: Native experiences and design tools
type: feat
date: 2026-12-14
status: completed
---

## Outcome
Provide editable native screens under packages/examples/chat-bench/src/experiences. Keep app-specific wiring separate. Use existing native APIs and share behavior across static Tailwind and StyleX sources. No registry, installer or distribution tooling.

## Implementation units
1. Form module in form/ with two exported screens TailwindForm and StyleXForm. Validate and focus fields, provide picker and confirmation, support system appearance. Test invalid and accepted data.
2. Conversation module in chat/ exporting TailwindChat and StyleXChat. Stream cancellable provider-neutral responses, handle attachments, Markdown and fenced code with native views, keyboard clearance and swipe alternatives. Test chunk boundaries and cancellation.
3. DevTools native overlay playground with interactive controls, theme editor and automatic editable token output. Keep examples opt-in, avoid production imports and test generated output.
4. Compose through native tabs with platform-specific options, adaptive panes and swipeable rows. Include biometric lock and recovery, connectivity and sync states, reduced motion and haptic presets and guarded activity templates. Test fallback states. Keep native setup explicit and avoid changing benchmark defaults.

## Verification and delivery
Check changed sources with focused TypeScript, style transforms and unit tests. Document integration and deferred native checks for both platforms. No builds or device runs. Review and push feature/native-experiences to origin for feature/shadcn-native only. Do not merge.
