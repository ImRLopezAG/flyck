// What `@flyck/i18n/plugin` imports at the top of the app's router entry: the package's
// registration, and the config the plugin serves from app.json's locales and catalogs.
import config from "virtual:flyck/i18n/config";
import { configureI18n } from "./register";

configureI18n(config);
