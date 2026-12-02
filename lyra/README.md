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

## Where things are

The app opens on `/`, the start screen. Everything else is one or two presses away — no
route needs to be typed into a URL bar:

| Route | Screen | Notes |
|---|---|---|
| `/` | Start | `tap to start` → Song Select. A diagnostics strip links the two instruments below. |
| `/select` | Song Select | Placeholder; phase 6 replaces it. All sixteen pairs playable; each medallion is its chart's level. |
| `/game` | Gameplay | `?song=…&difficulty=…`; defaults to Neon Skyline / Expert. |
| `/pause` | Pause menu | A transparent modal over `/game`; Resume, Restart, Quit. |
| `/results` | Results | Placeholder; phase 6 replaces it. |
| `/dev/clock` | Audio clock | The status-interval and anchor-error distributions. |
| `/spike` | Device spike | The phase-1 harness: device facts, four probes, the copied report. |
| `/spike/render`, `/spike/haptics`, `/spike/audio` | Probes | Reached from the harness rows. |

Hold the pause button for ~0.6 s during a run to open the diagnostics overlay.

## Other scripts

- `npm run typecheck` — TypeScript, strict, no emit.
- `npm run deps:check` — confirms every installed native module matches the version bundled with SDK 58 (what Expo Go can load).
