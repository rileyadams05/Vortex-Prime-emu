# Vortex Prime API

The Cloudflare Worker in this folder serves the production API for Vortex Prime.

It supports:

- Mods catalogue and uploads
- Authentication and user sessions
- NXE pairing/session APIs
- ModX publishing, authentication, catalogue, and submission APIs
- Compatibility redirects for established public routes
- VODKA Online website sign-in with Fluxer OAuth2

## Configuration

Use `wrangler.toml` for local development and `wrangler.ci.toml` for automated deployment. Copy `.env.example` when preparing local secrets; do not commit real credentials.

Deployments run through `.github/workflows/cloudflare-worker.yml`.

For VODKA Online, register `https://vortex-prime-emu.com/api/vodka/fluxer/callback` on the Fluxer application. `FLUXER_CLIENT_ID` is a Worker variable in `wrangler.ci.toml`; store `FLUXER_CLIENT_SECRET` as a GitHub Actions secret with the same name. `SESSION_SECRET` is also required on the Worker for the encrypted OAuth transaction and website session cookies. Only the `identify` scope is requested. The Worker immediately revokes the temporary Fluxer tokens after reading the account identity.
