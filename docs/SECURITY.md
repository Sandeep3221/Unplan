# Security

## Session and API boundaries

Next.js proxies the official Neon managed Better Auth SDK through `/api/auth/[...path]`. The provider owns password storage, Google OAuth, verification and recovery. Browser sessions use provider-managed cookies. Protected routes run through the SDK proxy and a server-side session check. The browser retrieves the session JWT on demand and sends it to the configured Express API in an Authorization header. Keep the API URL under the operator's control. Use HTTPS in production.

Express retrieves signing keys from the configured branch's Auth URL plus `/.well-known/jwks.json`. It accepts EdDSA JWTs, requires expiration and subject, and checks both issuer and audience against the Auth URL origin. Only verified email identities can synchronize a profile. The signed subject uniquely identifies the application user. The database owns the account status and role. Suspended accounts cannot use application endpoints. Offline JWT verification permits an already-issued token to remain valid until expiry after sign-out. [Neon JWT documentation](https://neon.com/docs/auth/guides/plugins/jwt)

Profile writes use strict Zod schemas and server-derived ownership. Keep credentials, identifiers from other services, passwords, cookies, JWTs and request bodies out of logs. Private responses use `Cache-Control: private, no-store`. The backend uses Helmet, an explicit origin allowlist, request IDs and a 100 KB JSON body limit.

## Configure the existing Neon branch

1. Select the project and database branch used by this installation. Open **Better Auth**, enable Auth, then copy the Auth URL from **Settings → Better Auth → Project Info**. Set `NEON_AUTH_BASE_URL` in both apps. Keep the database URI separately in `backend/.env` as `DATABASE_URL`. [Next.js setup](https://neon.com/docs/auth/quick-start/nextjs-api-only)
2. Under **Settings → Better Auth**, enable email sign-up and sign-in, enable **Verify at Sign-up**, and select **Verification code**. Enable Email OTP for the branch and configure email delivery. The same email service delivers password recovery codes. Test delivery to a real mailbox before launching. [Verification settings](https://neon.com/docs/auth/guides/email-verification) · [Email OTP](https://neon.com/docs/auth/guides/plugins/email-otp)
3. Add the frontend origins under **Auth → Configuration → Domains** for this branch. Include your development origin and the exact production HTTPS origin. Configure `CORS_ORIGINS` in Express with the same browser origins. [Trusted domains](https://neon.com/docs/auth/guides/configure-domains)
4. Generate a private cookie secret with `openssl rand -base64 32` or a cryptographically secure secret generator. Set it as `NEON_AUTH_COOKIE_SECRET` in the frontend server environment. All frontend instances for the same deployment must use the same value. [Server SDK](https://neon.com/docs/auth/reference/nextjs-server)
5. For Google, configure the Google provider under the branch's **Settings → Auth → OAuth providers**. For production, create a Google Cloud OAuth web client, configure consent, and register the authorized redirect URI `<NEON_AUTH_BASE_URL>/callback/google`. Save its client ID and secret in Neon. Set `NEXT_PUBLIC_GOOGLE_AUTH_ENABLED=true` before building the frontend. Neon shared Google keys support development testing. [Google OAuth setup](https://neon.com/docs/auth/guides/setup-oauth)

Keep secrets in ignored environment files or a deployment secret store. The public frontend variables are the API address and Google button flag.
