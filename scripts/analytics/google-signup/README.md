# Google signup destination for PostHog

Use `configuration()` from `config.mjs` to build the destination definition with `destination.hog`. It listens for the server's `auth:account_create` event and filters test accounts. The server must supply a consent-qualified Google click ID and its timestamp.

1. Set `customerId`, `loginCustomerId`, `conversionActionId`, and the UTC launch cutoff `startAt`. Use numeric Google Ads IDs without separators.
2. Set `oauthClientId`, `oauthClientSecret`, and `oauthRefreshToken` in PostHog's encrypted inputs. Use an OAuth client with offline access to the Data Manager scope (`https://www.googleapis.com/auth/datamanager`).
3. Save the destination disabled. The `validateOnly` input defaults to `true`. An enabled destination submits conversions only when `validateOnly` is explicitly `false`.

For manual diagnostics, use `configuration(true)` with the same OAuth inputs and the ingestion receipt's `requestId`. Keep this function disabled for automatic event processing. Run it manually to retrieve processing status.
