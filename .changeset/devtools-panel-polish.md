---
"@flyck/devtools": patch
---

The devtools panel serves the fonts its UI asks for instead of answering 404, gives each panel an id from its name so a saved layout survives the Telemetry and Session panels appearing, no longer hides each pane's tab strip under the panel content, shows themed and translucent colours in the Styles panel as hex with a swatch, and shows each telemetry record's details, such as an error's source and message. The on-device overlay keeps each line to one line, which also silences the Text renderer hint it raised.
