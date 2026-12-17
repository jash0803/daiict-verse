/**
 * Fresher guide (F3): the info card you get by tapping a building, plus the "Fresher tour" route.
 * Same Hinglish/Gujarati campus tone as lines.ts. Keep each line short: it has to fit a phone card.
 *
 * UNVERIFIED: every `timings` line and most tips are best guesses. The owner (or any student, via a PR)
 * should fix them. Shop menus are NOT repeated here: the card pulls them from SHOPS in content/quests.ts.
 */

export interface GuideEntry {
  id: string;
  /** Title on the card. `{name}` is replaced with the tapped building's OSM name (for the hostel wings etc.). */
  title: string;
  icon: string;
  /** Small caps line above the title. */
  kind: string;
  /** OSM building/area names this entry covers (exact match). */
  names?: string[];
  /** Places/SHOPS ids this entry covers (used for shops, the gate and waypoints). */
  places?: string[];
  /** One or two lines: what happens here. */
  what: string;
  timings: string;
  tips: string[];
}

export const GUIDE: GuideEntry[] = [
  // ---------- academic ----------
  {
    id: 'lt', title: '{name}', icon: '🎓', kind: 'Lecture theatre', names: ['Lecture Theatre 1', 'Lecture Theatre 2', 'Lecture Theatre 3'],
    what: 'Big tiered halls for core lectures: 200+ students, one projector, one prof with a mic that never works.',
    timings: 'Classes ~8:00–17:30, Mon–Fri',
    tips: ['Back benches fill first. Come early or sit in front and pretend it was the plan.', 'LT2 vs LT3 confusion is a rite of passage. Check the timetable.', 'Charging points are rare: carry a full phone.'],
  },
  {
    id: 'cep', title: 'CEP Block', icon: '🏛️', kind: 'Academic', names: ['CEP Block'],
    what: 'Classrooms and tutorial rooms around a courtyard. Smaller classes, labs-ke-baad tutorials.',
    timings: 'Classes ~8:00–17:30',
    tips: ['The courtyard is the quiet spot between classes.', 'Room numbers make sense after week 3. Maybe.'],
  },
  {
    id: 'lab', title: 'Lab Building', icon: '🧪', kind: 'Academic', names: ['Lab Building'],
    what: 'Computer labs, electronics and comms labs. Where your lab file is born and your weekends die.',
    timings: 'Labs ~8:00–18:00 (some open late before deadlines)',
    tips: ['Save to the cloud, not to the lab PC. Trust no lab PC.', 'Lab partner choose karna = semester ka sabse important decision.'],
  },
  {
    id: 'rc', title: 'Resource Centre', icon: '📚', kind: 'Library', names: ['Resource Centre'],
    what: 'The library: books, journals, quiet reading halls and very strong AC.',
    timings: 'Usually 8:00–late night; extended during exams',
    tips: ['Carry your ID card: no ID, no entry, no issue.', 'Exam week mein seat milna = luck. Go before 10.', 'Return books on time. The fine notices are real.'],
  },
  {
    id: 'fb', title: '{name}', icon: '👩‍🏫', kind: 'Faculty offices', names: ['Faculty Block 1', 'Faculty Block 2', 'Faculty Block 3', 'Faculty Block 4'],
    what: 'Professors\' offices. Come here for doubts, project chats and "sir, deadline extend ho sakta hai?"',
    timings: 'Office hours vary by prof; mail first',
    tips: ['Mail before you knock. Subject line with your roll number.', 'Ringing your cycle bell outside is a bold choice.'],
  },
  {
    id: 'admin', title: 'Admin', icon: '🏢', kind: 'Office', names: ['Admin'],
    what: 'Academic and accounts offices: fees, bonafide certificates, ID cards, scholarship forms.',
    timings: 'Office hours ~9:30–17:30, Mon–Fri (lunch break in between)',
    tips: ['Keep 2 photocopies of everything. Always.', 'Go before lunch break, not at 1:15.'],
  },

  // ---------- student life ----------
  {
    id: 'cafeteria', title: 'Cafeteria', icon: '🍛', kind: 'Food', names: ['Cafeteria Building'], places: ['cafeteria'],
    what: 'The main canteen: thalis, snacks and the chai that runs the campus.',
    timings: 'Breakfast ~7:30 · lunch 12–14 · snacks ~17:00 · dinner ~19:30–21:30',
    tips: ['Lunch rush hits at 12:30 sharp. Go at 12:10 or 13:30.', 'Cafeteria ki chai > sab kuch.'],
  },
  {
    id: 'nescafe', title: 'NesCafe', icon: '☕', kind: 'Food', names: ['NesCafe'], places: ['nescafe'],
    what: 'Coffee, Maggi and the official all-nighter fuel station.',
    timings: 'Late into the night',
    tips: ['Cold coffee before a 9 AM quiz is a strategy, not a habit.'],
  },
  { id: 'kakas', title: "Kaka's Shop", icon: '🏪', kind: 'Food', places: ['kakas'], what: 'Chai, Maggi, Parle-G and life advice. Kaka knows everyone\'s order.', timings: 'Morning to late evening', tips: ['Udhaar band che. Carry cash or UPI.'] },
  { id: 'amul', title: 'Amul Parlour', icon: '🍦', kind: 'Food', places: ['amul'], what: 'Ice cream, lassi and cold drinks for the Gandhinagar garmi.', timings: 'Daytime till evening', tips: ['April afternoon + lassi = survival.'] },
  { id: 'juice', title: 'Juice Centre', icon: '🥤', kind: 'Food', places: ['juice'], what: 'Fresh juice, sugarcane and sandwiches.', timings: 'Daytime till evening', tips: ['Ganna with lemon and ginger. Trust.'] },
  { id: 'laxmi', title: 'Laxmi Bakery', icon: '🥐', kind: 'Food', places: ['laxmi'], what: 'Puffs, cakes and birthday-party supplies.', timings: 'Daytime till evening', tips: ['Wing birthday? Cake from here, midnight surprise from you.'] },
  { id: 'kpp', title: 'K++', icon: '🍕', kind: 'Food', places: ['kpp'], what: 'Snacks and quick bites close to the hostels.', timings: 'Evening and late night', tips: ['Late-night hunger ka seedha jawab.'] },
  {
    id: 'oat', title: 'OAT', icon: '🎭', kind: 'Open-air theatre', names: ['OAT'],
    what: 'The open-air theatre: Synapse nights, club performances, movie screenings, and late-night adda.',
    timings: 'Open all day; events in the evening',
    tips: ['Synapse pro-night here = the loudest night of the year.', 'Steps at sunset are prime photo spot.'],
  },
  {
    id: 'sac', title: '{name}', icon: '🏀', kind: 'Student Activity Centre', names: ['Student Activity Center 1', 'Student Activity Center 2'],
    what: 'Gym, indoor games, club rooms and practice halls. Where clubs actually happen.',
    timings: 'Roughly 6:00–22:00',
    tips: ['Club inductions happen in the first month. Join at least one.', 'Gym slots fill in the evening; mornings are empty.'],
  },
  {
    id: 'ground', title: 'Ground', icon: '🏏', kind: 'Sports', names: ['Ground'],
    what: 'The big cricket and football ground. Concours matches, Navratri garba, and 6 PM gully cricket.',
    timings: 'Open all day; best after 17:00',
    tips: ['Evening match chalu hoy to join kari lo. Nobody checks skill.', 'Navratri nights: the whole campus is here.'],
  },
  {
    id: 'courts', title: 'Sports courts', icon: '🏐', kind: 'Sports',
    what: 'Basketball and volleyball courts. First come, first served.',
    timings: 'Open all day; lights in the evening',
    tips: ['"Next game humara" is a binding contract.'],
  },
  {
    id: 'clinic', title: 'DAU General Clinic', icon: '🩺', kind: 'Health', names: ['DAU General Clinic'],
    what: 'The campus clinic: a doctor for fevers, cuts, and "sir, medical certificate milega?"',
    timings: 'Daytime clinic hours; ask the guard for emergencies at night',
    tips: ['Save the clinic and ambulance numbers on day 1.'],
  },

  // ---------- hostels ----------
  {
    id: 'wing', title: '{name}', icon: '🛏️', kind: 'Boys hostel', names: ['A Wing', 'B Wing', 'C Wing', 'D Wing', 'E Wing', 'F Wing', 'G Wing', 'H Wing'],
    what: 'Boys\' hostel wing: 3 floors of rooms, common rooms and the wing rivalry that never ends.',
    timings: 'Open 24×7 for residents; visitor rules apply',
    tips: ['Learn your wingmates\' names in week 1. They\'re your family now.', 'Wing night chai sessions are serious business.'],
  },
  {
    id: 'lm', title: 'Block L & M', icon: '🛏️', kind: 'Hostel', names: ['Block L & M'],
    what: 'The newer hostel block, a bit away from the A–H wings.',
    timings: 'Open 24×7 for residents',
    tips: ['Cycle saves you 5 minutes to the LTs. Every day.'],
  },
  {
    id: 'horw', title: 'House of Residence Women', icon: '🛏️', kind: 'Girls hostel', names: ['House of Residence Women'],
    what: 'The girls\' hostel (J/K wings). Residents only past the entrance.',
    timings: 'In-time rules apply; check the hostel notice board',
    tips: ['Wing events here are legendary. Rangoli competition, anyone?'],
  },

  // ---------- outdoors and misc ----------
  {
    id: 'pond', title: 'Lotus Pond', icon: '🪷', kind: 'Chill spot', names: ['Lotus Pond'],
    what: 'The pond everyone photographs. Lotuses, frogs and the best sunset on campus.',
    timings: 'Always open; golden hour ~18:00',
    tips: ['P for photo mode here at sunset = guaranteed DP.'],
  },
  { id: 'tulip', title: 'Tulip Garden', icon: '🌷', kind: 'Garden', names: ['Tulip Garden'], what: 'A quiet garden to sit, call home, or pretend to read.', timings: 'Always open', tips: ['Peacocks own this garden. You\'re visiting.'] },
  { id: 'ltparking', title: 'LT Parking', icon: '🅿️', kind: 'Parking', names: ['LT Parking'], what: 'Cycle and two-wheeler parking near the LTs.', timings: 'Always open', tips: ['Lock your cycle. Seriously. Both wheels.'] },
  { id: 'gate', title: 'Main Gate', icon: '🚪', kind: 'Entrance', places: ['gate'], what: 'The main entrance. Guards check ID cards; autos wait just outside.', timings: 'Open 24×7, ID checks at night', tips: ['Carry your ID card everywhere. The guard remembers faces, not names.'] },
  { id: 'facres', title: '{name}', icon: '🏡', kind: 'Faculty housing', names: ['Faculty Residence 1', 'Faculty Residence 2', 'Faculty Residence 3', 'Faculty Residence 4'], what: 'Homes for faculty families. Residential area: keep it quiet.', timings: 'Residents only', tips: ['No speeding through here, please. Kids play outside.'] },
  { id: 'utility', title: '{name}', icon: '⚡', kind: 'Utility', names: ['Substation', 'DG Room'], what: 'Power for the campus. When the lights flicker, this is where someone is running.', timings: 'Staff only', tips: ['Not a hangout. Respect the danger board.'] },
  { id: 'net', title: 'Net House', icon: '🌱', kind: 'Nursery', names: ['Net House'], what: 'Shade-net nursery where the campus plants are grown.', timings: 'Staff only', tips: ['Every tree on campus started somewhere. Probably here.'] },
];

/** Shown on shop cards above the SHOPS menu highlights. */
export const GUIDE_TEXT = {
  menuHead: 'Must-try',
  tour: '🧭 Fresher tour',
  tourResume: '🧭 Resume tour',
  close: 'Close',
  tapHint: 'Walk up to a building and press Tab (or tap "You\'re near") for its info',
  tourStart: 'Fresher tour shuru! Follow the 📍 waypoint.',
  tourStop: (n: number, total: number, name: string) => `Tour stop ${n}/${total}: ${name}`,
  tourNext: (name: string) => `Next stop: ${name}`,
  tourDone: 'Tour complete! Ab tu officially campus jaanta hai.',
  unknown: 'Not in the guide yet. Know what happens here? Send a PR to src/content/guide.ts!',
};

/** The Fresher tour, in order. Each stop is a Places id; the card for that place opens on arrival. */
export const TOUR: { place: string; line: string }[] = [
  { place: 'gate', line: 'Welcome to DA-IICT! Pehla rule: ID card hamesha saath.' },
  { place: 'admin', line: 'Fees, bonafide, ID card: sab yahin. Photocopies ready rakhna.' },
  { place: 'lt2', line: 'Most core lectures happen in the LTs. Find your seat early.' },
  { place: 'cep', line: 'Tutorials and smaller classes. Courtyard = break spot.' },
  { place: 'lab', line: 'Labs. Save your work to the cloud.' },
  { place: 'rc', line: 'The library. Exam week mein yahin milenge sab.' },
  { place: 'cafeteria', line: 'Food! Lunch rush 12:30 se pehle aao.' },
  { place: 'sac1', line: 'Gym, games and clubs. Join one this month.' },
  { place: 'oat', line: 'Synapse lives here. So do late-night baatein.' },
  { place: 'ground', line: 'Cricket, football, garba. Evening = ground time.' },
  { place: 'pond', line: 'Last stop: Lotus Pond. Take a photo (P), you earned it.' },
];

/** Reward for finishing the tour (once). */
export const TOUR_REWARD = { xp: 100, rupees: 50 };
