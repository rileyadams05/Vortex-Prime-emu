# VODKA server directory

The website uses the existing Fluxer website session to authorize listing creation and removal. Public listings are stored in a separately named Durable Object in the existing SQLite-backed namespace. The website session does not authenticate the game.

## Host workflow

1. Sign in on the VODKA Online website and create a listing under Hosting.
2. Save the returned heartbeat token securely. The token is displayed once. The listing ID is shown in the confirmation.
3. Configure the dedicated server to send a heartbeat every 30 seconds. A listing appears after its first heartbeat and disappears after 90 seconds without one.
4. Remove the listing from the website to revoke its token.

## API

All paths are relative to https://vortex-prime-emu.com. The Fluxer prefix keeps browser requests within the existing session cookie scope.

- GET /api/vodka/fluxer/servers returns currently reporting servers.
- POST /api/vodka/fluxer/servers creates a listing using the website session. Send JSON with name, host, port, mode, description and capacity. Mode is roleplay, freeroam or racing. The response contains server and heartbeatToken.
- GET /api/vodka/fluxer/servers/mine returns the signed-in user's listings.
- DELETE /api/vodka/fluxer/servers/{id} removes a listing owned by the signed-in user.
- POST /api/vodka/fluxer/servers/{id}/heartbeat accepts Authorization: Bearer {heartbeatToken} and JSON {"players": 3}. The dedicated server should send the current player count.

Browser mutations require the production site Origin header. Heartbeat tokens must stay on the server and must never be included in public listings.

Existing listings in the retired other category remain visible to their owners for removal, but are excluded from public results. Hosts can recreate them using one of the three supported modes.

The directory currently trusts host-reported counts and does not independently verify endpoint ownership or UDP reachability. Add endpoint verification, moderation and rate limiting before opening registration broadly. The VODKA dedicated server and launcher still need to implement the heartbeat and directory client integrations. This website change does not modify those applications.
