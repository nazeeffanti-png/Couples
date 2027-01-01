# Fanti & Vick — Our Little Universe

A private, mobile-first space for two people to message, celebrate each other, save memories, plan activities, and have voice or video calls.

## What’s in the first release

- Email/password sign-up and sign-in with Supabase Auth
- One private shared space, joined with a single-use invitation code
- Live messages and love notes
- Celebrations, shared activities, and a text scrapbook
- One-to-one voice/video calls with WebRTC and private Supabase Realtime signaling
- Responsive preview mode when Supabase is not configured; preview edits are stored in this browser only

Calls use WebRTC peer-to-peer media. Call records are stored, but call audio/video is not recorded. Calls require microphone/camera permission and a secure HTTPS origin (localhost is also secure for development). A STUN server is configured by default. Some networks require a TURN relay; configure the optional `VITE_TURN_*` values below with credentials from a TURN provider for best reliability. Keep TURN credentials private and rotate them as needed.

## Run locally

Requirements: Node.js 24+.

```sh
npm install
npm run dev
```

Without environment variables, the app opens in preview mode. Preview data is local to the browser and is not shared with another device.

## Connect Supabase

1. Create a Supabase project.
2. In the Supabase SQL Editor, run [`supabase/schema.sql`](supabase/schema.sql) once. It creates the tables, pairing RPCs, row-level security policies, and Realtime publication/policies.
3. In Supabase Auth settings, enable email/password sign-in and set the local and deployed app URLs as allowed redirect URLs.
4. Copy `.env.example` to `.env.local` and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` from the project’s API settings. The anon/publishable key is intended for browser use; **never** put a service-role key in this app.
5. Restart the dev server. Create an account and a shared space; share its one-time invite code with the other person. The code expires after 14 days.
6. Deploy the static `dist/` output to an HTTPS static host. Add the deployed URL to the Supabase Auth redirect allowlist and configure the same public Supabase URL/key in the hosting provider’s build environment.

Optional TURN settings:

```dotenv
VITE_TURN_URL=turn:turn.example.com:3478
VITE_TURN_USERNAME=...
VITE_TURN_CREDENTIAL=...
```

Use temporary/rotatable TURN credentials from your provider; values embedded in a browser build are visible to users. Do not use a permanent shared TURN secret.

## Build

```sh
npm run build
npm run preview
```

## Android APK

The project is wrapped with Capacitor. With Android SDK platform 36, build tools 36.0.0, and Java 21 installed:

```sh
npm run android:apk
```

The installable debug APK is written to `android/app/build/outputs/apk/debug/app-debug.apk`. To publish an APK, push the project to GitHub and run **Actions → Build Android APK**, entering a release tag such as `v0.1.1`. The workflow builds a debug-signed APK and attaches it to that GitHub Release. Configure repository Actions secrets named `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` before building if you want shared accounts enabled in that APK. Optional `VITE_TURN_URL`, `VITE_TURN_USERNAME`, and `VITE_TURN_CREDENTIAL` secrets enable TURN for calls.

## Privacy and current scope

Row-level security restricts shared records to members of the corresponding space; invite codes are accepted only once and a space is limited to two accounts. Calls exchange WebRTC offers, answers, and ICE candidates over private, authenticated Realtime channels. Audio/video flows peer-to-peer (or through the configured TURN relay) and is not stored by this app.

The initial release keeps memories text-only and does not include photo uploads, push notifications, call recording, or a hosted Supabase project. Configure your own Supabase project before using the app for private messages or calls.
