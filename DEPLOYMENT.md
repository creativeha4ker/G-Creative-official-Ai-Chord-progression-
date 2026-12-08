# G-Creative Official AI Chord Detector

## Backend hosting

The app uses a Node.js/Express backend for audio upload, DSP analysis, recording storage, playback, MIDI export and Gemini harmony insights. Deploy the repository using the included Dockerfile on a container host.

Configure these environment variables on the host:

- `GEMINI_API_KEY`: Gemini API key (server-side secret only).
- `PORT`: Usually supplied by the host; defaults to 3000.
- `STORAGE_ROOT`: Set to a mounted persistent volume, for example `/data/gcreative-storage`.
- `CORS_ORIGINS`: Optional comma-separated list of trusted browser origins. Capacitor's `https://localhost` origin is allowed by default.

Attach a persistent disk/volume at the path configured by `STORAGE_ROOT`. Without it, uploaded audio and saved analyses may be lost when the container is replaced or restarted.

The API currently has no user sign-in layer. Before sharing a public production URL widely, add authentication and per-user authorization/rate limits to protect uploaded recordings and control Gemini/API usage.

## Android APK

The GitHub Actions workflow builds a debug APK. Add a repository Actions variable named `VITE_API_BASE_URL` containing the HTTPS URL of the deployed backend (no trailing slash), then run **Actions → Build Android APK → Run workflow**. The APK uses the remote backend while its interface is bundled locally.

The APK is a debug build for testing and direct installation, not a Play Store release-signed build.
