/// <reference path="../types/virtual-intl.d.ts" />
declare module "virtual:flyck/i18n/config" {
  const config: import("./config").I18nRuntimeConfig;
  export default config;
}

declare module "virtual:flyck/i18n/catalog/*" {
  const messages: Readonly<Record<string, string>>;
  export default messages;
}
