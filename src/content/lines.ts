/**
 * Every line an NPC can say. Hinglish, Gujarati and campus in-jokes live here so they can be
 * reviewed in one place (see CONTRIBUTING.md, "Writing game content"). Keep lines short: they show in a speech
 * bubble for a few seconds. No real names of real people.
 */

/** What students say depends on what the bell schedule has them doing. */
export type StudentMood = 'rush' | 'class' | 'food' | 'evening' | 'night' | 'idle';
export type StaffRole = 'guard' | 'kaka' | 'canteen' | 'professor';

export const STUDENT_LINES: Record<StudentMood, string[]> = {
  rush: [
    'Bell padi gayi, bhaago!',
    'LT pe attendance le rahe hain kya?',
    'Proxy laga dena yaar, plz.',
    'Two minutes late = absent. Classic.',
    'Kaunsa LT? 2 ya 3? Kabhi yaad nahi rehta.',
    'Slides already upload hain na? Toh kyun jaa rahe hain?',
    'Chal chal, prof gate band kar dega.',
  ],
  class: [
    'Lab ka deadline aaj raat 11:59 hai.',
    'Kal ka quiz surprise tha ya main hi bhool gaya?',
    'Assignment kisi ne kiya? Bas reference ke liye.',
    'Resource Centre mein AC chal raha hai, wahi chalte hain.',
    'Viva mein kuch bhi poochh lete hain bhai.',
  ],
  food: [
    'Aaj mess mein kya hai? Phir se aloo?',
    'Cafeteria ki chai > sab kuch.',
    'NesCafe chalein? Maggi mood hai.',
    'Kem cho! Jamvanu thai gayu?',
    'Juice Centre wala aaj khula hai kya?',
    'Ek cutting, do maska bun.',
  ],
  evening: [
    'Ground pe match hai, aaja!',
    'OAT pe practice hai aaj Synapse ke liye.',
    'Basketball court khaali hai, chal.',
    'Peacock ne phir se mera photo kharaab kar diya.',
    'Sunset ke time Lotus Pond best hai.',
  ],
  night: [
    'Raat ke 2 baje bhi NesCafe hi sahara hai.',
    'Wing mein koi Maggi bana raha hai, smell aa rahi hai.',
    'Kal 8:00 ki class? Nahi jaa raha.',
    'Codeforces round hai aaj raat.',
    'Majama? Neend nathi aavti.',
  ],
  idle: [
    'Hey fresher! Kaunsi wing?',
    'Kem cho?',
    'Placement season aa raha hai, darr lag raha hai.',
    'Cycle mast hai tumhari.',
    'Map dekhna hai toh M dabao.',
    'Kutte se mat darna, woh sabke dost hain.',
    'Wifi yahan bhi nahi aata.',
  ],
};

export const STAFF_LINES: Record<StaffRole, string[]> = {
  guard: [
    'ID card dikhao, beta.',
    'Andar jaana hai? Register mein entry karo.',
    'Cycle andar dheere chalana.',
    'Raat ko 11 ke baad gate band.',
    'Fresher ho? Hostel seedha andar, left side.',
  ],
  kaka: [
    'Aavo aavo! Su joie che?',
    'Chai garam che, lai lo.',
    'Udhaar band che, beta.',
    'Exam time? Biscuit lai jao, energy aavshe.',
    'Kaka ni dukaan, 24 kalak khulli.',
  ],
  canteen: [
    'Thali ready che, line ma aavo.',
    'Roti garam garam!',
    'Plate pachhi muki dejo, beta.',
    'Aaj special: dal dhokli.',
    'Coupon lavo, pachhi jamvanu.',
  ],
  professor: [
    'Why are you not in class?',
    'Submit the assignment by tonight. No extensions.',
    'This will come in the end-sem. Note it down.',
    'Attendance below 80%? Meet me in my cabin.',
    'Cycle chalate hue phone? Stop that.',
  ],
};

/** When the player rides fast past someone. */
export const NEAR_MISS_LINES = [
  'Arre dhyaan se!',
  'Bhai brake hai ki nahi?',
  'Cycle hai, rocket nahi!',
  'Dhire chalavo!',
];

export function pick<T>(list: T[], rand: () => number = Math.random): T {
  return list[Math.floor(rand() * list.length)];
}
