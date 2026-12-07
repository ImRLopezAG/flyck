# @flyck/auth

Authentication, secure storage and biometric locks for Flyck apps.

Install with `flyck add auth`. Set the callback and optional Face ID usage text in `app.json`:

```json
["@flyck/auth/plugin", { "callback": "myapp://auth/callback", "faceIdUsageDescription": "Unlock with Face ID." }]
```

Create an auth instance with `createAuth` from `@flyck/auth`, then pass it to the root route's `auth` option. Provider adapters live at `@flyck/auth/workos`, `@flyck/auth/oidc` and `@flyck/auth/better-auth`; install `better-auth` when using that adapter. Tests import `mockBiometrics` from `@flyck/auth/testing` and register the extension with `@flyck/auth/register` before constructing routes.
