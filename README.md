# J-Tone

Personal browser guitar studio.

## Why I Built This

I love playing guitar in my free time, and I used to constantly switch between different apps and websites just to practice: one app for tuning, another for scales and chords, another for backing tracks, and searching online whenever I wanted to dial in a specific song's tone.

I built **J-Tone** to make things easier for myself by bringing all the essential tools I actually use together into one clean site. On top of the everyday practice tools, I added **Song To Amp**: instead of searching online or explaining my gear setup every time I want to learn a song, I can now generate exact Mustang LT25 & Stratocaster settings straight from one place.

## Features

- **Song To Amp** — Search any track via live autocomplete and generate exact Fender Mustang LT25 amp models (all 20 firmware models), EQ knobs (`Gain, Volume, Treble, Middle, Bass`), Stomp/Mod/Delay/Reverb slots with real LT25 parameters, Squier Stratocaster 5-way pickup compensation, live AI tone refinement, and direct Ultimate Guitar & Songsterr links.
- **Chromatic Tuner** — Real-time Web Audio autocorrelation pitch detection (Hz & cents) with lock-in indicator and playable standard tuning reference strings.
- **Chord Recognizer** — 8192-point FFT 12-note chroma analyzer for live chord detection and progression history.
- **Fretboard Explorer** — Interactive 15-fret guitar neck with 12 scales, 12 chord types, 11 alternate tunings, Notes/Intervals toggle, and clickable plucked guitar audio.
- **Jam & Backing** — Live Web Audio backing progressions (12-Bar Blues, Classic Rock, Funk, Pop, Ballad, Neo-Soul) across all 12 keys with Tap Tempo, Drums/Bass/Chords toggles, and one-click links to matching solo scales on the Fretboard.
- **Cloud Sync & Access Lock** — Presets, looked-up chords, ear training level and Riff Vault recordings sync across devices via Supabase (with local fallback). The app creates its own private storage bucket and optional PIN/password protection.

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
