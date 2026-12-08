// The i18n plugin serves each locale's catalog chunk; harnesses import one for its Intl data.
declare module "virtual:flyck/i18n/catalog/*" {
  const messages: Readonly<Record<string, string>>;
  export default messages;
}
