// What `@flyck/i18n/plugin` imports at the top of the app's router entry: the package's
// registration, and the config the plugin serves from app.json's locales and catalogs.
// Plural rules and relative time for the app's locales, where Hermes lacks them; an app that
// only uses useT() never imports the package index, which also loads them.
import "virtual:flyck/i18n/intl";
import config from "virtual:flyck/i18n/config";
import { configureI18n } from "./register";

configureI18n(config);
