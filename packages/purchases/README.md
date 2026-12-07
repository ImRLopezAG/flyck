# @flyck/purchases

In-app purchases and entitlement routing for Flyck apps, on StoreKit 2 and Google Play Billing.

Install with `flyck add purchases`, which lists `@flyck/purchases/plugin` in `app.json`. Pass `definePurchases(...)` to the root route's `purchases` option, guard routes with `requireEntitlement`, and use `purchases`, `useEntitlements` and `useProducts` from `@flyck/purchases`. Only apps with this package get the Play Billing dependency. Tests that build routers by hand import `@flyck/purchases/register` first.
