// The i18n config @flyck/i18n/plugin serves to the bundle, for tests that pass it to `withI18n`.
declare module "virtual:flyck/i18n/config" {
  const config: import("@flyck/i18n").I18nRuntimeConfig;
  export default config;
}
// The i18n plugin serves each locale's catalog chunk; harnesses import one for its Intl data.
declare module "virtual:flyck/i18n/catalog/*" {
  const messages: Readonly<Record<string, string>>;
  export default messages;
}
