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
| `/` | Start | `tap to start` → Home, and starts the menu music. The diagnostics strip now lives on Home. |
| `/home` | Home | Five destinations: Rhythm Game, Customization, Profile (an in-screen sheet), Settings, Shop. |
| `/select` | Song Select | The DJ-disk carousel. All sixteen pairs playable; each medallion is its chart's level. |
| `/shop` | Shop | Skins and Partner sections in one scrolling screen; a card opens the Skin Detail pop-up. |
| `/shop-item` | Skin Detail | `?item=…`; a transparent modal over the Shop — the purchase flow and the preview toggle. |
| `/customization` | Customization | Equip a skin or a partner. Every card is pressable; refusals come from the economy. |
| `/settings` | Settings | Eight live rows, export save data, clear local cache, and the three-step delete chain. |
| `/game` | Gameplay | `?song=…&difficulty=…`; defaults to Neon Skyline / Expert. |
| `/pause` | Pause menu | A transparent modal over `/game`; Resume, Restart, Quit. |
| `/results` | Results | Placeholder; phase 7 replaces it. |
| `/dev/clock` | Audio clock | The status-interval and anchor-error distributions. |
| `/spike` | Device spike | The phase-1 harness: device facts, four probes, the copied report. |
| `/spike/render`, `/spike/haptics`, `/spike/audio` | Probes | Reached from the harness rows. |

Hold the pause button for ~0.6 s during a run to open the diagnostics overlay.

## Other scripts

- `npm run typecheck` — TypeScript, strict, no emit.
- `npm run deps:check` — confirms every installed native module matches the version bundled with SDK 58 (what Expo Go can load).
