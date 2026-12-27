import type { StudioTool } from "@/components/InteractiveHome";

export type AlbumId = Exclude<StudioTool, "home">;

export interface Album {
  id: AlbumId;
  title: string;
  /** Volledige naam boven de pagina, als de titel op de home korter moet */
  heading?: string;
  description: string;
  /** Wat het is, in een paar woorden: het krabbeltje aan de CD op de home. */
  note: string;
  /** Hoofdkleur van de hoes; ook de kleur waar je doorheen vliegt. */
  color: string;
  /** Leesbare tekstkleur op `color`. */
  onColor: string;
  /** Uitleg bij het opengeschoven doosje: waarvoor, hoe, en een tip. */
  inside: [string, string, string];
}

export const ALBUMS: Album[] = [
  {
    id: "song-to-amp",
    title: "Tone Match",
    note: "amp settings for any song",
    description:
      "Name a song and get the Mustang LT25 settings for it, matched to your Strat.",
    color: "#e5281c",
    onColor: "#ffffff",
    inside: [
      "The sound of a song on your own amp, without an hour of turning knobs.",
      "Type the artist and the song. You get the amp model, every knob, the effects and your pickup position.",
      "Too bright or too thin? Say so and it adjusts. Save it and it gets burned to a CD.",
    ],
  },
  {
    id: "tuner",
    title: "Tuner",
    note: "gets every string in tune",
    description:
      "Play a note through your mic or USB interface and see how far off it is.",
    color: "#12b877",
    onColor: "#03150d",
    inside: [
      "All six strings in tune before you start.",
      "Press Start Listening and play one string. The disc turns left when you're flat and right when you're sharp.",
      "When the disc stands still, you're in tune. Click a string name to hear its note.",
    ],
  },
  {
    id: "chord-recognizer",
    title: "Chord Finder",
    note: "names the chord you play",
    description: "Strum anything. It listens and tells you which chord that was.",
    color: "#2f6bff",
    onColor: "#ffffff",
    inside: [
      "Finds the name of that chord you stumbled on.",
      "Press Start Listening and strum. The ring shows which notes it hears, and the loud ones reach further out.",
      "Your last eight chords stay on the page, so you can write the progression down.",
    ],
  },
  {
    id: "fretboard",
    title: "Fretboard",
    note: "every scale on the neck",
    description:
      "Find any scale or chord on the neck, in eleven tunings, and hear it.",
    color: "#ffab0a",
    onColor: "#1a1000",
    inside: [
      "Every scale and chord, laid out on the neck.",
      "Pick a root note, then a scale or a chord. Click any note on the neck to hear it.",
      "It knows eleven tunings, and can show intervals in place of note names.",
    ],
  },
  {
    id: "jam",
    title: "Backing",
    note: "a band to solo over",
    description:
      "Pick a style or a real song, then solo over live drums, bass and chords.",
    color: "#ece7dc",
    onColor: "#0c0c0c",
    inside: [
      "Drums, bass and chords to solo over, in any key.",
      "Choose a style, or a real song and the band plays its chords. Set the tempo and press play.",
      "Record a take and the coach points out where you rushed or missed a note.",
    ],
  },
  {
    id: "looper",
    title: "Looper",
    note: "stack riffs into a loop",
    description: "Record a riff, stack three more on top, and keep the good ones.",
    color: "#8a45ff",
    onColor: "#ffffff",
    inside: [
      "A whole band made of one guitar.",
      "Set the tempo and record a riff. Then stack up to three more on top.",
      "Keep the good ones in your riff vault, or download them as a WAV.",
    ],
  },
  {
    id: "fifths",
    title: "Fifths",
    heading: "Circle of Fifths",
    note: "which chords fit together",
    description:
      "Turn the circle of fifths to any key and see which chords belong to it.",
    color: "#ff5c9d",
    onColor: "#22000f",
    inside: [
      "The circle of fifths, on a disc you can turn.",
      "Turn a key to the top. The six chords in the window belong to it, and you can play each one.",
      "Writing a song? Keys next to each other share all notes but one, so switching between them sounds natural.",
    ],
  },
  {
    id: "ear",
    title: "Ear",
    heading: "Ear Training",
    note: "play back what you hear",
    description: "Hear a riff, find it on your guitar, and see the notes you got right.",
    color: "#1fd3e8",
    onColor: "#00181c",
    inside: [
      "Learn songs by ear, one short riff at a time.",
      "You hear a chord and a riff. Play it back on your guitar and the disc fills in every note you find.",
      "Three clean riffs in a row and they get longer, faster and bluer.",
    ],
  },
];
