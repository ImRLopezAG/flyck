---
"@flyck/ui": patch
---

`Checkbox` and the new `RadioGroup` import from `@flyck/ui` and render on both platforms. iOS has no checkbox, so a labelled `Checkbox` is a grouped-list row with a checkmark while checked (as multiple-choice lists in Settings are) and an unlabelled one is a completion circle, as in Reminders; Android keeps the MaterialCheckBox. `RadioGroup` is an inline picker on iOS (a section with a checkmark on the chosen row) and a column of MaterialRadioButtons on Android. `@flyck/ui/android` still exports `Checkbox`, now the shared component, and `RadioButton`.
