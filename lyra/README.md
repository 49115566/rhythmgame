# Lyra

Expo (SDK 58) + TypeScript app for the Lyra rhythm-game device spike.

## Run it

Install dependencies once:

```sh
cd lyra && npm install
```

Start the dev server, then scan the QR code with Expo Go on the iPhone (same Wi-Fi network):

```sh
cd lyra && npm start
```

If the LAN cannot reach the phone, use the tunnel fallback:

```sh
cd lyra && npm run start:tunnel
```

## Other scripts

- `npm run typecheck` — TypeScript, strict, no emit.
- `npm run deps:check` — confirms every installed native module matches the version bundled with SDK 58 (what Expo Go can load).
