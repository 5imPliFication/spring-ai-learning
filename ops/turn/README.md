# TURN relay for voice calls

Call audio goes straight from browser to browser (WebRTC). That fails for some people, typically on mobile data or
corporate networks, because neither side can reach the other. A TURN server relays the audio for them.

Without TURN, calls still work for most home networks (STUN only), so this is optional for local development.

## Run

```sh
cd ops/turn
cp .env.example .env    # TURN_SECRET=$(openssl rand -hex 32), TURN_REALM=your domain
docker compose up -d
```

Open on the host: `3478/tcp+udp`, `5349/tcp` (TLS, needs a certificate: add `--cert`/`--pkey`), `49160-49200/udp`.

## Backend

```sh
CALL_TURN_URLS=turn:turn.example.com:3478?transport=udp,turn:turn.example.com:3478?transport=tcp
CALL_TURN_SECRET=<same as TURN_SECRET>
```

The backend never hands out the secret. `GET /api/v1/calls/ice-servers` returns a credential that expires after
`CALL_TURN_TTL` (default 6h): username `<expiry>:<userId>`, password `base64(HMAC-SHA1(secret, username))`.
coturn checks it with the same secret (`--use-auth-secret`).

The relay refuses to forward to private and loopback addresses, so it can't be used to reach your internal network.
Because of that, test TURN with two devices on different networks (e.g. a phone on mobile data), not on one LAN.
