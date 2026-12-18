/**
 * Campus events (fests and festivals), grouped by the committee that runs them. The engine in `src/systems/events.ts` reads this list.
 * There are no dates or hours: the player starts and stops each one from the Events panel, at any time.
 * Force any event for screenshots with `?event=<id>`.
 */

export interface EventDef {
  id: string;
  name: string;
  icon: string;
  /** Short blurb for the banner's second line and for notice boards (F2). */
  blurb: string;
  /** A `Places` id (src/systems/places.ts): 'oat', 'ground', 'rc', 'cep', 'sac1', … */
  place: string;
  /** Overrides the place's name in "live at …". */
  placeName?: string;
  /** NPC crowd target: the share of students' plans that head here (0..1), and how wide they spread (m). */
  crowd: { share: number; radius: number };
  /** Overheard lines and banner chatter. Same Hinglish/Gujarati tone as lines.ts. */
  lines: string[];
  /** Emoji stickers for photo mode (A4) while the event is live. */
  stickers: string[];
  /** Banner colour. */
  color: string;
  /** Which `COMMITTEES` entry runs it; the Events panel groups by this. */
  committee: CommitteeId;
}

export type CommitteeId = 'synapse' | 'cultural' | 'sports' | 'ieee';

/** Events panel groups, in display order. */
export const COMMITTEES: { id: CommitteeId; name: string; color: string }[] = [
  { id: 'synapse', name: 'Synapse Committee', color: '#d6336c' },
  { id: 'cultural', name: 'Cultural Committee', color: '#e8590c' },
  { id: 'sports', name: 'Sports Committee', color: '#1b2a4a' },
  { id: 'ieee', name: 'IEEE', color: '#1c7ed6' },
];

export const EVENTS: EventDef[] = [
  {
    id: 'synapse', name: 'Synapse', icon: '🎉', color: '#d6336c', committee: 'synapse',
    blurb: 'The cultural fest. DJ set at the OAT, pronite on the Ground: CO2, confetti, #DAkaTyohaar.',
    place: 'oat', placeName: 'OAT & Ground', crowd: { share: 0.6, radius: 14 },
    lines: [
      'Synapse aa gaya, ab padhai band!',
      'DJ night ke liye pass liya?',
      'OAT pe jagah nahi hai bhai, aage chal.',
      'Pro-show ka artist kaun hai is baar?',
      'Fest tee pehen ke aana, photo khinchwani hai.',
      'Kal 8:30 ka lecture? Haha. Nahi.',
      '#DAkaTyohaar! Pronite Ground pe hai, chal jaldi.',
      'CO2 blast hua aur confetti sar pe. Best night.',
      'Hungrito gully mein maggi khatam? Phir se?',
    ],
    stickers: ['🎉', '🎤', '🎧', '✨', '🔥', '🎊'],
  },
  {
    id: 'navratri', name: 'Tarang', icon: '🪔', color: '#e8590c', committee: 'cultural',
    blurb: 'Garba on the Ground every night. Chaniya choli and kediyu compulsory (almost).',
    place: 'ground', crowd: { share: 0.7, radius: 22 },
    lines: [
      'Ghoomar nahi, garba! Teen taali, chalo.',
      'Dandiya laaya? Nahi toh haath se hi.',
      'Raat ke 12 baje bhi energy full hai.',
      'Kem cho! Garba ramva aavo cho ne?',
      'Kal ka quiz? Mataji sambhaal lenge.',
    ],
    stickers: ['🪔', '💃', '🕺', '🌼', '🥁'],
  },
  {
    id: 'concours', name: 'Concours', icon: '🏆', color: '#1b2a4a', committee: 'sports',
    blurb: 'The inter-university sports fest. Matches on the Ground and the courts all day, night games under the floodlights.',
    place: 'ground', crowd: { share: 0.5, radius: 24 },
    lines: [
      'Final mein DAU vs Ahmedabad Uni. Popcorn ready.',
      'Umpire biased hai, likh ke le lo.',
      'Jersey ka number 7 lena tha, mil gaya 69.',
      'Chal, ek over toh khel le.',
      'Army band ka bagpipe suna? Goosebumps aa gaye.',
      'Raat ko volleyball court pe khade rehne ki bhi jagah nahi.',
      'Floodlights on, football abhi khatam nahi hua.',
    ],
    stickers: ['🏆', '🏏', '⚽', '🥇'],
  },
  {
    id: 'ifest', name: 'i.Fest', icon: '💻', color: '#1c7ed6', committee: 'ieee',
    blurb: 'The tech fest. Every technical club puts up a stall at its spot. Demos and free stickers.',
    place: 'cep', placeName: 'the tech club spots', crowd: { share: 0.45, radius: 12 },
    lines: [
      'Hackathon mein 36 ghante, 0 ghante neend.',
      'Free stickers! Laptop pe jagah bachi hai?',
      'Mera project bas demo mein crash hota hai.',
      'Stall pe goodies khatam? Itni jaldi?',
    ],
    stickers: ['💻', '🤖', '🧑‍💻', '⚡'],
  },
  {
    id: 'uttarayan', name: 'Uttarayan', icon: '🪁', color: '#f08c00', committee: 'cultural',
    blurb: 'Kites over every hostel terrace, a patang bazaar on the Ground, tukkal after dark. Kai po che!',
    place: 'ground', crowd: { share: 0.4, radius: 20 },
    lines: [
      'Kai po che!',
      'Manjo dhyaan thi, haath kapaai jashe.',
      'Undhiyu ane jalebi kya che?',
      'Aaj class? Uttarayan che, bhai.',
      'Saanje tukkal chadhaavishu. Terrace pe aavje.',
    ],
    stickers: ['🪁', '☀️', '🧵'],
  },
  {
    id: 'holi', name: 'Holi', icon: '🎨', color: '#ae3ec9', committee: 'cultural',
    blurb: 'Dhuleti on the Ground: DJ, dhol, gulaal clouds and thandai. Wear the shirt you hate.',
    place: 'ground', crowd: { share: 0.6, radius: 20 },
    lines: [
      'Bura na mano, Holi hai!',
      'Gulaal laga ke hi jaana, warna entry nahi.',
      'Mera white shirt… RIP.',
      'Paani wale guns kisne laaye?',
      'Thandai mein kuch mila toh nahi? Pakka?',
      'Dhol wale bhaiya ruk hi nahi rahe!',
      'Organic rang hai, chinta mat kar. Teen din mein utar jayega.',
      'Rain dance ke neeche chal, peela dhul jayega.',
    ],
    stickers: ['🎨', '🌈', '💦', '🥁', '🥛', '🔫'],
  },
  {
    id: 'youth-run', name: 'Youth Run', icon: '🏃', color: '#1c8fd6', committee: 'synapse',
    blurb: "Synapse's 7 km run. Flag-off on the road outside the Main Gate, U-turn, back through the arch.",
    place: 'gate', placeName: 'the Main Gate', crowd: { share: 0.35, radius: 7 },
    lines: [
      'Saat kilometre? Main toh Kaka ke yahan tak hi jaata hoon.',
      'Bib pin kar le, warna timing nahi milegi.',
      'Subah 6 baje uthna hi asli race hai.',
      'Free tee ke liye aaya hoon. Honestly.',
      'U-turn ke baad seedha gate, phir refreshments!',
      'Paani pee le, Gandhinagar ki dhoop abhi aayegi.',
    ],
    stickers: ['🏃', '🏅', '👟', '💧', '⏱️'],
  },
];

export const EVENT_TEXT = {
  live: (where: string) => ` live at ${where}`,
  liveShort: (where: string) => `LIVE · ${where}`,
  arrive: (e: EventDef) => `${e.name}! Vibe check passed.`,
  waypoint: (e: EventDef, where: string) => `Waypoint set: ${e.name} at ${where}`,
};
