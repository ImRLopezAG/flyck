// The i18n config nitro-router/plugin/i18n serves to the bundle, for tests that pass it to `withI18n`.
declare module "virtual:nitro-router/i18n/config" {
  const config: import("nitro-router/i18n").I18nRuntimeConfig;
  export default config;
}
