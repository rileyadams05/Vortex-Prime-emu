# Vortex Prime

The website features these projects:

- **NXE** — an Aurora-inspired Xbox dashboard for Developer Mode.
- **ModX** — a Windows desktop trainer library for discovering games and saving running-process selections. Community table execution is not connected yet.
- **VODKA** — a Windows x64 Xbox Series compatibility layer and desktop launcher, with its public repository on GTAHub. Downloads are pending.

The static website is published from `docs/` by GitHub Pages. Cloudflare Workers provide the retained API and ModX integrations. Homepage repository buttons link to the public NXE, VODKA, and ModX repositories; downloads are pending.

The VODKA Online page at `/vodka/online/` describes the optional FasterMP launcher integration and links to FasterMP's live server directory and hosting page. Website Fluxer sign-in uses a Cloudflare Worker OAuth callback with server-side PKCE and an encrypted, HTTP-only cookie. It is separate from VODKA's game integration.

## Development

Install dependencies and run the active-project regression suite:

```powershell
npm ci
npm test
```

GitHub Pages deploys when relevant website files change on `main`. Cloudflare Workers deploy from the existing Cloudflare workflow when `cloudflare/` changes.
