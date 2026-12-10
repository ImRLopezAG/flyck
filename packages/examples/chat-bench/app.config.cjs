// Read by EAS CLI only; Flyck reads app.json. Put the id `eas project:info` or expo.dev shows in projectId.
module.exports = () => ({
  name: "ChatBench",
  slug: "flyck-eas-test",
  extra: { eas: { projectId: "1c2a688c-32bb-41ec-bf0f-83ece429f1e9" } },
});
