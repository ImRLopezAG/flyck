declare module "virtual:nitro-router/i18n/config" {
  const config: import("./config").I18nRuntimeConfig;
  export default config;
}

declare module "virtual:nitro-router/i18n/catalog/*" {
  const messages: Readonly<Record<string, string>>;
  export default messages;
}

declare module "virtual:nitro-router/i18n/intl" {}
