// The i18n config flyck/plugin/i18n serves to the bundle, for tests that pass it to `withI18n`.
declare module "virtual:flyck/i18n/config" {
  const config: import("flyck/i18n").I18nRuntimeConfig;
  export default config;
}
