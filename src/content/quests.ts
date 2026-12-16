/**
 * Text for the Phase 5 systems: levels, quests, shops, races and achievements.
 * Logic lives in src/systems/; only words (and shop prices) live here, so writers can edit them in one place.
 * Same tone rules as lines.ts: short, Hinglish/Gujarati welcome, no real names of real people.
 */

export const LEVELS = [
  { name: 'Fresher', xp: 0 },
  { name: 'Sophomore', xp: 300 },
  { name: 'Junior', xp: 900 },
  { name: 'Senior', xp: 2000 },
  { name: 'Alumni', xp: 4000 },
] as const;

/** Hostel wings the player can pick on the welcome screen. `building` is the OSM name. */
export const WINGS = [
  { id: 'A', label: 'A', name: 'A Wing', building: 'A Wing' },
  { id: 'B', label: 'B', name: 'B Wing', building: 'B Wing' },
  { id: 'C', label: 'C', name: 'C Wing', building: 'C Wing' },
  { id: 'D', label: 'D', name: 'D Wing', building: 'D Wing' },
  { id: 'E', label: 'E', name: 'E Wing', building: 'E Wing' },
  { id: 'F', label: 'F', name: 'F Wing', building: 'F Wing' },
  { id: 'G', label: 'G', name: 'G Wing', building: 'G Wing' },
  { id: 'H', label: 'H', name: 'H Wing', building: 'H Wing' },
  { id: 'LM', label: 'L&M', name: 'Block L & M', building: 'Block L & M' },
  { id: 'HORW', label: 'HoR W', name: 'HoR Women', building: 'House of Residence Women' },
] as const;
export type WingId = (typeof WINGS)[number]['id'];

export interface MenuItem { id: string; name: string; price: number; blurb: string; perk?: { mult: number; secs: number; label: string } }
export interface ShopText { id: string; name: string; greeting: string[]; broke: string; menu: MenuItem[] }

const CHAI_PERK = { mult: 1.15, secs: 60, label: 'Chai energy' };
const COFFEE_PERK = { mult: 1.15, secs: 60, label: 'Caffeine rush' };
const JUICE_PERK = { mult: 1.15, secs: 90, label: 'Fresh juice' };

export const SHOPS: ShopText[] = [
  {
    id: 'cafeteria', name: 'Cafeteria', greeting: ['Thali ready che, line ma aavo.', 'Aaj special: dal dhokli.'], broke: 'Coupon nathi? Paisa pan nathi?',
    menu: [
      { id: 'thali', name: 'Gujarati thali', price: 70, blurb: 'Dal, bhaat, rotli, shaak. Unlimited rotli if you smile.' },
      { id: 'chai', name: 'Cutting chai', price: 10, blurb: 'Half glass, full power.', perk: CHAI_PERK },
      { id: 'samosa', name: 'Samosa', price: 15, blurb: 'Hot by 11, cold by 11:05.' },
      { id: 'pavbhaji', name: 'Pav bhaji', price: 60, blurb: 'Extra butter is not optional.' },
    ],
  },
  {
    id: 'nescafe', name: 'NesCafe', greeting: ['Cold coffee? Hot coffee? Maggi?', 'Raat ke 2 baje bhi khula hai.'], broke: 'UPI fail ho gaya kya?',
    menu: [
      { id: 'coldcoffee', name: 'Cold coffee', price: 50, blurb: 'The official fuel of every all-nighter.', perk: COFFEE_PERK },
      { id: 'hotcoffee', name: 'Hot coffee', price: 30, blurb: 'Pairs well with a 9 AM quiz.', perk: COFFEE_PERK },
      { id: 'maggi', name: 'Maggi', price: 40, blurb: 'Two minutes. Never two minutes.' },
    ],
  },
  {
    id: 'kakas', name: "Kaka's Shop", greeting: ['Aavo aavo! Su joie che?', 'Chai garam che, lai lo.'], broke: 'Udhaar band che, beta.',
    menu: [
      { id: 'maggi', name: 'Masala Maggi', price: 40, blurb: "Kaka's secret: extra masala, zero explanation." },
      { id: 'chai', name: 'Kaka ni chai', price: 10, blurb: 'Kadak. Like the attendance policy.', perk: CHAI_PERK },
      { id: 'bunmaska', name: 'Bun maska', price: 20, blurb: 'Breakfast, lunch, or dinner. Your call.' },
      { id: 'biscuit', name: 'Parle-G', price: 10, blurb: 'Exam time energy, as prescribed by Kaka.' },
    ],
  },
  {
    id: 'amul', name: 'Amul Parlour', greeting: ['Thandu thandu ice cream!', 'Lassi fresh che.'], broke: 'Chhutta nathi?',
    menu: [
      { id: 'lassi', name: 'Amul lassi', price: 25, blurb: 'Garmi mein jannat.' },
      { id: 'icecream', name: 'Ice cream cone', price: 30, blurb: 'Melts faster than your CPI.' },
      { id: 'kool', name: 'Kool Cafe', price: 25, blurb: 'Coffee, but make it a bottle.', perk: COFFEE_PERK },
    ],
  },
  {
    id: 'juice', name: 'Juice Centre', greeting: ['Mosambi, ganna, mixed fruit?', 'Fresh juice, fresh mind.'], broke: 'Paisa pehle, juice pachhi.',
    menu: [
      { id: 'mosambi', name: 'Mosambi juice', price: 30, blurb: 'Vitamin C for the viva.', perk: JUICE_PERK },
      { id: 'ganna', name: 'Sugarcane juice', price: 25, blurb: 'With lemon and ginger. Obviously.', perk: JUICE_PERK },
      { id: 'sandwich', name: 'Veg sandwich', price: 35, blurb: 'Grilled, with green chutney.' },
    ],
  },
  {
    id: 'laxmi', name: 'Laxmi Bakery', greeting: ['Puff garam che!', 'Birthday cake order karvo che?'], broke: 'Cake ma udhaar nathi.',
    menu: [
      { id: 'puff', name: 'Veg puff', price: 20, blurb: 'Flaky. Gets everywhere.' },
      { id: 'pastry', name: 'Pineapple pastry', price: 35, blurb: 'Birthday bump not included.' },
      { id: 'khari', name: 'Khari', price: 15, blurb: 'Best dipped in chai.' },
    ],
  },
  {
    id: 'kpp', name: 'K++', greeting: ['Printout? Stationery? Snacks?', 'Lab record ni file joie?'], broke: 'Printout free nathi, beta.',
    menu: [
      { id: 'printout', name: 'Assignment printout', price: 20, blurb: 'Submitted at 11:58 PM. Printed at 11:59.' },
      { id: 'pen', name: 'Blue pen', price: 10, blurb: 'You will lose it by the next lecture.' },
      { id: 'chips', name: 'Chips packet', price: 20, blurb: 'Half air, half regret.' },
    ],
  },
];

export const PROMPTS = {
  guard: 'Show ID to the guard',
  shop: (name: string) => `Open ${name}`,
  race: (name: string) => `Start race: ${name}`,
  quest: 'Interact',
};

export const GUARD_ID_LINES = [
  'ID card dikhao, beta. … Theek hai, fresher. Welcome to DA-IICT!',
  'Naya admission? Register mein naam likho. Hostel seedha andar.',
];

export const QUEST_TEXT = {
  firstDay: {
    title: 'First day, again',
    blurb: 'Every DA-IICT story starts at the Main Gate.',
    steps: [
      'Show your ID to the guard at the Main Gate',
      'Find your hostel: {wing}',
      'Make it to a Lecture Theatre',
      'Lunch at the Cafeteria: buy anything',
    ],
    done: 'Free roam unlocked. Campus is yours, fresher.',
  },
  kaka: { title: "Maggi at Kaka's", blurb: 'A rite of passage. Daily.', steps: ["Buy a Maggi at Kaka's Shop (shop row by the south wall, past the hostels)"] },
  library: { title: 'Library hours', blurb: 'The AC is the real reason everyone studies here.', steps: ['Spend 60 seconds at the Resource Centre'] },
  sunset: { title: 'Golden hour', blurb: 'Lotus Pond, 5 to 7 PM. Bring nobody, it is still nice.', steps: ['Be at the Lotus Pond between 17:00 and 19:00 IST'] },
  faculty: {
    title: 'Faculty Block tour', blurb: 'Know where your profs hide before you need a signature.',
    steps: ['Visit Faculty Block 1', 'Visit Faculty Block 2', 'Visit Faculty Block 3', 'Visit Faculty Block 4'],
  },
  nightOwl: { title: 'Night owl', blurb: 'Deadline tonight. Coffee now.', steps: ['Buy a coffee at NesCafe between 22:00 and 04:00 IST'] },
  oat: { title: 'Synapse rehearsal', blurb: 'The OAT needs an audience, even for practice.', steps: ['Hang out at the OAT for 30 seconds'] },
  gateDash: { title: 'Gate dash', blurb: 'Show the campus you can move.', steps: ['Finish the Gate dash race'] },
} as const;

export const RACE_TEXT = {
  bell: { name: 'Bell sprint', blurb: 'Your wing to the nearest LT before the bell.' },
  gate: { name: 'Gate dash', blurb: 'Main Gate to the Cafeteria. Hungry legs are fast legs.' },
  pond: { name: 'Pond loop', blurb: 'Once around the Lotus Pond. Mind the peacocks.' },
  hostel: { name: 'Hostel run', blurb: 'A Wing to H Wing through the hostel lanes.' },
};
export const RACE_LINES = {
  countdown: ['3', '2', '1', 'GO!'],
  cancelled: 'Race cancelled.',
  falseStart: 'False start! Stay in the ring until GO.',
  modeSwitch: 'Race cancelled: no switching rides mid-race (and no scooters!).',
  timeout: 'Race timed out. Chai break?',
  newBest: 'New personal best!',
};
/** Rival names on the seeded leaderboard: "<wing> <role>". No real people. */
export const RIVAL_ROLES = ['senior', 'topper', 'sports sec', 'TA', 'fresher', 'night owl', 'cyclist'];

export const ACHIEVEMENT_TEXT: Record<string, { name: string; desc: string; icon: string }> = {
  firstSteps: { name: 'First Steps', desc: 'Walk 100 m on campus.', icon: '👟' },
  idVerified: { name: 'ID Verified', desc: 'The guard let you in.', icon: '🪪' },
  homeWing: { name: 'Home Sweet Wing', desc: 'Find your hostel wing.', icon: '🏠' },
  freeRoam: { name: 'Orientation Done', desc: 'Finish the first-day quests.', icon: '🎒' },
  neverLate: { name: 'Never Late', desc: 'Beat par on the Bell sprint.', icon: '🔔' },
  maggiMonk: { name: 'Maggi Monk', desc: 'Buy 5 Maggi.', icon: '🍜' },
  shopHopper: { name: 'Shop Hopper', desc: 'Buy something at all 7 shops.', icon: '🛍️' },
  bigSpender: { name: 'Big Spender', desc: 'Spend ₹1000 in total.', icon: '💸' },
  twoWheels: { name: 'Two Wheels', desc: 'Cycle 5 km.', icon: '🚲' },
  explorer: { name: 'Explorer', desc: 'Visit 20 different places.', icon: '🧭' },
  goldenHour: { name: 'Golden Hour', desc: 'Watch the sunset at the Lotus Pond.', icon: '🌅' },
  nightOwl: { name: 'Night Owl', desc: 'Late-night coffee at NesCafe.', icon: '🦉' },
  podium: { name: 'Podium', desc: 'Top any race leaderboard.', icon: '🏆' },
  wingPride: { name: 'Wing Pride', desc: 'Put your wing at #1 in the daily tally.', icon: '🚩' },
  alumni: { name: 'Alumni', desc: 'Reach the Alumni level.', icon: '🎓' },
  festTee: { name: 'Fest Tee', desc: 'Attend Synapse at the OAT.', icon: '👕' },
  clubJoined: { name: 'Club Scene', desc: 'Join a campus club.', icon: '🏅' },
  clubHopper: { name: 'Club Hopper', desc: 'Join 3 campus clubs.', icon: '🎪' },
};

export const TOASTS = {
  levelUp: (name: string) => `Level up! You're a ${name} now.`,
  pocketMoney: (r: number) => `Pocket money from home: +₹${r}`,
  broke: 'Not enough ₹.',
  questDone: (title: string) => `Quest complete: ${title}`,
  achievement: (name: string) => `Achievement: ${name}`,
};
