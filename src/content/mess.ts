/**
 * The weekly mess menu shown on the Cafeteria label and said by the canteen staff (src/systems/mess.ts).
 *
 * HOW TO UPDATE (no coding needed):
 *  1. Change the dishes below to what's on the real mess board this week.
 *  2. Set `updated` to today's date (YYYY-MM-DD). After 14 days without an update the game adds "menu may be old".
 *  3. Keep each meal short: dishes joined by commas, the way the canteen board writes them.
 *
 * UNVERIFIED: this whole menu is a guess at a typical Gujarat hostel mess. Owner/students, please replace it.
 */
export type Meal = 'breakfast' | 'lunch' | 'snacks' | 'dinner';
export type Day = 'sun' | 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat';

export const MESS: { updated: string; week: Record<Day, Record<Meal, string>> } = {
  updated: '2026-12-16',
  week: {
    mon: { breakfast: 'Poha, jalebi, chai', lunch: 'Dal, bhaat, bhindi shaak, rotli', snacks: 'Samosa, chai', dinner: 'Paneer butter masala, rotli, jeera rice' },
    tue: { breakfast: 'Upma, banana, chai', lunch: 'Kadhi, khichdi, aloo shaak, rotli', snacks: 'Bhel', dinner: 'Chole, puri, rice, salad' },
    wed: { breakfast: 'Aloo paratha, curd, chai', lunch: 'Dal, bhaat, ringan shaak, rotli', snacks: 'Vada pav', dinner: 'Veg biryani, raita, papad' },
    thu: { breakfast: 'Idli, sambhar, chutney', lunch: 'Rajma, rice, cabbage shaak, rotli', snacks: 'Khaman, chai', dinner: 'Sev tameta, bhakri, khichdi' },
    fri: { breakfast: 'Thepla, chhundo, chai', lunch: 'Dal, bhaat, mix veg, rotli', snacks: 'Dabeli', dinner: 'Pav bhaji, pulao, gulab jamun' },
    sat: { breakfast: 'Methi thepla, curd, chai', lunch: 'Gujarati thali: dal, bhaat, shaak, rotli, shrikhand', snacks: 'Maggi', dinner: 'Dal fry, jeera rice, rotli' },
    sun: { breakfast: 'Chole bhature, chai', lunch: 'Undhiyu, puri, kadhi, rice', snacks: 'Sandwich, coffee', dinner: 'Dal dhokli, khichdi, papad' },
  },
};

/** Serving windows in IST hours, [open, close). UNVERIFIED timings. */
export const MEAL_HOURS: Record<Meal, [number, number]> = {
  breakfast: [7.5, 9.5],
  lunch: [12, 14.5],
  snacks: [16.5, 18],
  dinner: [19.5, 22],
};

export const MEAL_NAME: Record<Meal, string> = { breakfast: 'nashto', lunch: 'lunch', snacks: 'snacks', dinner: 'dinner' };
export const MEAL_ICON: Record<Meal, string> = { breakfast: '🍳', lunch: '🍛', snacks: '🥟', dinner: '🍽️' };

/** Cafeteria label lines. `now` is while a meal is being served, `next` is the next meal coming up. */
export const MESS_TEXT = {
  now: (meal: Meal, dishes: string) => `Aaj ${MEAL_NAME[meal]}: ${dishes}`,
  next: (meal: Meal, at: string, dishes: string, tomorrow: boolean) => `${tomorrow ? 'Kaale' : 'Aagal'} ${MEAL_NAME[meal]} (${at}): ${dishes}`,
  old: 'menu may be old',
};

/** What the canteen staff say about the menu (mixed in with STAFF_LINES.canteen). `{meal}` and `{dishes}` get filled in. */
export const MESS_LINES = {
  now: [
    'Aaj {meal}: {dishes}. Line ma aavo!',
    '{dishes}, garam garam che. Plate lo!',
    'Aaje {meal} ma {dishes}. Jaldi karo, khatam thai jashe.',
  ],
  next: [
    'Hamna kai nathi. {meal} ma {dishes} aavshe.',
    'Thodi var pachhi aavo, {meal} ma {dishes} che.',
  ],
  old: 'Board juno che, menu badlai gayu hoy to maaf karjo.',
};
