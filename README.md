# J-Tone

Personal browser guitar studio built for a **Candy Apple Red Squier Stratocaster** and a **Fender Mustang LT25** amplifier.

## Features

- **Song To Amp** — Search any track via live autocomplete and generate exact Fender Mustang LT25 amp models (all 20 firmware models), EQ knobs (`Gain, Volume, Treble, Middle, Bass`), Stomp/Mod/Delay/Reverb slots with real LT25 parameters, Squier Stratocaster 5-way pickup compensation, live AI tone refinement, and direct Ultimate Guitar & Songsterr links.
- **Chromatic Tuner** — Real-time Web Audio autocorrelation pitch detection (Hz & cents) with lock-in indicator and playable standard tuning reference strings.
- **Chord Recognizer** — 8192-point FFT 12-note chroma analyzer for live chord detection and progression history.
- **Fretboard Explorer** — Interactive 15-fret guitar neck with 12 scales, 12 chord types, 11 alternate tunings, Notes/Intervals toggle, and clickable plucked guitar audio.
- **Jam & Backing** — Live Web Audio backing progressions (12-Bar Blues, Classic Rock, Funk, Pop, Ballad, Neo-Soul) across all 12 keys with Tap Tempo, Drums/Bass/Chords toggles, and one-click links to matching solo scales on the Fretboard.
- **Cloud Sync & Access Lock** — Cross-device preset sync via Supabase (with local fallback) and optional PIN/password protection.

## Tech Stack

- **Next.js 15 (App Router)**, **React 19**, **TypeScript**, **Tailwind CSS v4**
- **Anime.js v4** (scroll & cassette-deck animations)
- **Web Audio API** (tuner, FFT chord recognition, plucked guitar & backing track synthesis)
- **Google Gemini API** (structured JSON tone generation)
- **Supabase** (cloud preset storage)

## Local Setup

```bash
npm install
cp .env.local.example .env.local
# Fill in GEMINI_API_KEY (and optionally SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, APP_ACCESS_CODE)
npm run dev
```

Built by **Jarne Dupon**.
