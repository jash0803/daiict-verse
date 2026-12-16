/**
 * Campus clubs (D9). `src/systems/clubs.ts` reads this list.
 *
 * Every club name, spot, puzzle and line here is UNVERIFIED (see docs/IDEAS.md, "Fests and clubs"): the owner or
 * club members should fix them through PRs. Same Hinglish/Gujarati campus tone as lines.ts, no real names.
 *
 * - `home`: the `Places` id (src/systems/places.ts) where the club's rep stands, by that building's door.
 * - Tech clubs: the trial is a "find the bug" quiz at the Lab Building (3 questions drawn from `bugs`, 2 to pass).
 * - Cultural clubs: the trial is watching the club's show at `venue` (OAT or SAC), then jumping in on stage:
 *   repeat the 5-step cue sequence with the four `cues` buttons.
 */

export type ClubKind = 'tech' | 'cultural';

export interface BugQuestion {
  /** Short snippet, shown monospaced. Keep it under ~6 lines so it fits a phone. */
  code: string;
  lang: string;
  ask: string;
  options: string[];
  /** Index into `options`. */
  answer: number;
  /** One line shown after answering. */
  why: string;
}

export interface ClubDef {
  id: string;
  name: string;
  /** Two-line name for the standee (use '\n'). */
  short: string;
  kind: ClubKind;
  icon: string;
  color: string;
  home: string;
  /** Cultural clubs: where the show happens (a `Places` id). */
  venue?: string;
  /** One line about the club for the club card. */
  blurb: string;
  /** What the rep says when you walk up. */
  greet: string[];
  /** Tech: the question pool (3 are drawn). */
  bugs?: BugQuestion[];
  /** Cultural: the four on-stage cue buttons, and lines the crowd shouts during the show. */
  cues?: [string, string, string, string];
  show?: string[];
  /** Said when you join. */
  welcome: string;
  /** The badge you get (photo frames and cosmetics read it through `clubBadges()`). */
  badge: string;
}

export const CLUBS: ClubDef[] = [
  // ------------------------------------------------------------------ tech
  {
    id: 'pclub', name: 'Programming Club', short: 'PROGRAMMING\nCLUB', kind: 'tech', icon: '🐞', color: '#1c7ed6', home: 'lab',
    blurb: 'Contests every weekend, CP sessions, and the eternal fight with off-by-one.',
    greet: ['Codeforces rating kitna hai? Koi baat nahi, sabka zero se shuru hota hai.', 'Ek bug dhoondh ke dikha, phir baat karte hain.'],
    welcome: 'Welcome to PClub! Sunday ka contest miss mat karna.',
    badge: 'PClub Debugger',
    bugs: [
      { lang: 'C', code: 'int sum = 0;\nfor (int i = 0; i <= n; i++)\n    sum += a[i];', ask: 'Array a has n elements. Where is the bug?',
        options: ['sum should be long', 'i <= n reads past the end', '+= should be =', 'No bug'], answer: 1, why: 'Off-by-one. a[n] exist hi nahi karta: garbage ya segfault.' },
      { lang: 'C', code: 'if (x = 5) {\n    printf("five");\n}', ask: 'Why does this always print "five"?',
        options: ['= assigns, should be ==', 'Missing semicolon', 'printf needs \\n', 'It doesn\'t'], answer: 0, why: 'Assignment hai, comparison nahi. Raat ke 3 baje ka classic.' },
      { lang: 'C++', code: '// lo, hi can be up to 2e9\nint mid = (lo + hi) / 2;', ask: 'What can go wrong in this binary search?',
        options: ['Should divide by 3', 'lo + hi can overflow int', 'mid must be a double', 'Nothing'], answer: 1, why: 'lo + (hi - lo) / 2 likho. WA on test 37 isi se aata hai.' },
      { lang: 'C', code: 'char *s = malloc(5);\nstrcpy(s, "hello");', ask: 'Find the bug.',
        options: ['malloc needs a cast', 'No room for the \\0', 'Use strcat instead', 'No bug'], answer: 1, why: '"hello" = 5 letters + \\0 = 6 bytes. Buffer overflow, bhai.' },
    ],
  },
  {
    id: 'dsc', name: 'Developer Student Club', short: 'DEVELOPER\nSTUDENT CLUB', kind: 'tech', icon: '🧑‍💻', color: '#2f9e44', home: 'cep',
    blurb: 'Web, apps and hackathons. Free stickers, unlimited deploy-on-Friday energy.',
    greet: ['Hackathon team mein ek banda kam hai. Tum JavaScript jaante ho?', 'Prod pe bug hai. Help karoge?'],
    welcome: 'DSC mein swagat! Laptop pe sticker lagao, ab tum official ho.',
    badge: 'DSC Dev',
    bugs: [
      { lang: 'JS', code: 'for (var i = 0; i < 3; i++)\n  setTimeout(() => console.log(i), 0);', ask: 'This prints 3 3 3. Why?',
        options: ['setTimeout is broken', 'var is shared: use let', '0 ms is too short', 'console.log is async'], answer: 1, why: 'var function-scoped hai, teeno callbacks ek hi i dekhte hain. let se 0 1 2.' },
      { lang: 'JS', code: 'if (items.length = 0) {\n  showEmpty();\n}', ask: 'The list is never empty-checked properly. Bug?',
        options: ['= should be ===', 'length is a method', 'showEmpty needs await', 'No bug'], answer: 0, why: 'Yeh length ko 0 kar deta hai. List hi gayab!' },
      { lang: 'JS', code: "const res = fetch('/api/mess');\nconsole.log(res.menu);", ask: 'Why is the menu undefined?',
        options: ['Wrong URL', 'fetch returns a Promise', 'const should be let', 'Mess is closed'], answer: 1, why: 'await fetch(...) aur phir await res.json(). Promise ka menu nahi hota.' },
      { lang: 'JS', code: '[10, 9, 1].sort()', ask: 'What does this return?',
        options: ['[1, 9, 10]', '[1, 10, 9]', '[10, 9, 1]', 'Error'], answer: 1, why: 'Default sort strings ki tarah karta hai. (a, b) => a - b do.' },
    ],
  },
  {
    id: 'ieee', name: 'IEEE Student Branch', short: 'IEEE\nSTUDENT BRANCH', kind: 'tech', icon: '🤖', color: '#0b7285', home: 'lab',
    blurb: 'Robots, circuits and Arduino projects that work only during the demo.',
    greet: ['Robot line follow nahi kar raha. Code dekhoge?', 'Soldering aati hai? Nahi? Seekh jaoge.'],
    welcome: 'IEEE family mein welcome! Multimeter apna le aana.',
    badge: 'IEEE Tinkerer',
    bugs: [
      { lang: 'C', code: 'while (1);\n{\n    blink_led();\n}', ask: 'The LED never blinks. Why?',
        options: ['Stray ; loops forever doing nothing', 'while(1) is illegal', 'LED is reversed', 'No bug'], answer: 0, why: 'Woh semicolon hi poora loop hai. LED wait karti reh jaayegi.' },
      { lang: 'C', code: 'uint8_t i;\nfor (i = 0; i < 300; i++)\n    read_sensor(i);', ask: 'The board hangs here. Why?',
        options: ['300 sensors is too many', 'uint8_t tops out at 255', 'i must start at 1', 'read_sensor is slow'], answer: 1, why: '255 ke baad wapas 0. Loop kabhi khatam nahi hota.' },
      { lang: 'C', code: '#define SQUARE(x) x * x\nint y = SQUARE(a + 1);', ask: 'With a = 2, y is 5, not 9. Why?',
        options: ['Macros can\'t do maths', 'It expands to a + 1 * a + 1', 'int overflow', 'a is a float'], answer: 1, why: 'Brackets lagao: ((x) * (x)). Macro copy-paste karta hai, sochta nahi.' },
      { lang: 'C', code: 'float v = 5 / 2;\nprintf("%f", v);', ask: 'Why does it print 2.000000?',
        options: ['%f rounds down', '5 / 2 is integer division', 'float is too small', 'printf bug'], answer: 1, why: '5.0 / 2 likho. Pehle int division, baad mein float.' },
    ],
  },
  {
    id: 'mstc', name: 'Microsoft Student Tech Club', short: 'MICROSOFT\nSTUDENT TECH', kind: 'tech', icon: '🥽', color: '#5f3dc4', home: 'cep',
    blurb: 'Cloud, AI and Python workshops. Also the VR headset everyone queues for.',
    greet: ['Python workshop hai aaj. Indentation se darr toh nahi lagta?', 'Ek chhota sa bug hai, 2 minute ka kaam.'],
    welcome: 'MSTC mein welcome! Workshop ka certificate LinkedIn pe daalna mat bhoolna.',
    badge: 'MSTC Pythonista',
    bugs: [
      { lang: 'Python', code: 'def add(item, bag=[]):\n    bag.append(item)\n    return bag', ask: 'add(1) then add(2) returns [1, 2]. Why?',
        options: ['append is wrong', 'The default list is shared', 'return is indented', 'Python bug'], answer: 1, why: 'Default [] ek hi baar banta hai. bag=None use karo.' },
      { lang: 'Python', code: 'if score > 90:\nprint("A grade")', ask: 'Why does this crash?',
        options: ['print needs brackets', 'Missing indentation', 'score is a string', '90 needs quotes'], answer: 1, why: 'Python mein indentation hi brackets hai. IndentationError.' },
      { lang: 'Python', code: 'nums = [1, 2, 3, 4]\nfor n in nums:\n    nums.remove(n)', ask: 'nums ends up as [2, 4]. Why?',
        options: ['remove is buggy', 'Removing while looping skips items', 'for needs range()', 'No bug'], answer: 1, why: 'Loop chalte chalte list chhoti ho rahi hai. Copy pe loop karo: nums[:].' },
      { lang: 'Python', code: 'print(0.1 + 0.2 == 0.3)', ask: 'What does this print?',
        options: ['True', 'False', 'Error', '0.3'], answer: 1, why: 'Floating point! 0.30000000000000004. math.isclose() use karo.' },
    ],
  },
  // ------------------------------------------------------------------ cultural
  {
    id: 'music', name: 'Music Club', short: 'MUSIC\nCLUB', kind: 'cultural', icon: '🎸', color: '#e8590c', home: 'sac1', venue: 'oat',
    blurb: 'Jam rooms at SAC, unplugged nights at the OAT, and one guitar shared by twelve people.',
    greet: ['Jamming session hai OAT pe. Sunne aaoge?', 'Gaana aata hai? Bathroom singer bhi chalega.'],
    cues: ['🥁 Dhol', '🎸 Strum', '🎹 Keys', '🎤 Sing'],
    show: ['Once more! Once more!', 'Wonderwall mat bajana please.', 'Dhol ki awaaz Gandhinagar tak!', 'Encore!'],
    welcome: 'Music Club mein swagat! Kal jam session, capo leke aana.',
    badge: 'Music Club Jammer',
  },
  {
    id: 'dance', name: 'Dance Club', short: 'DANCE\nCLUB', kind: 'cultural', icon: '💃', color: '#d6336c', home: 'oat', venue: 'oat',
    blurb: 'Hip-hop, Bollywood and garba practice till the guard turns the lights off.',
    greet: ['Practice OAT pe hai. Dekh ke seekh lo, phir stage pe!', 'Two left feet? Perfect, ek left aur ek right sikhayenge.'],
    cues: ['👈 Left', '👉 Right', '👏 Clap', '🌀 Spin'],
    show: ['Kya step hai yaar!', 'Synapse ka opening yahi hoga.', 'Hook step! Hook step!', 'Garba version bhi karo!'],
    welcome: 'Dance Club mein welcome! Practice raat 9 baje, late aaye toh 20 push-ups.',
    badge: 'Dance Crew',
  },
  {
    id: 'drama', name: 'Drama Club', short: 'DRAMA\nCLUB', kind: 'cultural', icon: '🎭', color: '#862e9c', home: 'oat', venue: 'oat',
    blurb: 'Street plays, stage plays, and dramatic exits from every group chat.',
    greet: ['Nukkad natak hai aaj. Audience chahiye, aur ek extra actor bhi.', 'Rona aata hai on cue? Exam result yaad kar lo.'],
    cues: ['😮 Gasp', '😂 Laugh', '😢 Cry', '🙇 Bow'],
    show: ['Wah! Wah!', 'Prof ki mimicry? Dangerous.', 'Ending mein twist tha!', 'Standing ovation!'],
    welcome: 'Drama Club mein swagat! Script kal milegi, dialogues aaj se yaad karo.',
    badge: 'Drama Club Star',
  },
  {
    id: 'film', name: 'Film Club', short: 'FILM\nCLUB', kind: 'cultural', icon: '🎬', color: '#495057', home: 'lt2', venue: 'sac2',
    blurb: 'Weekend screenings, short films shot on phones, and long arguments about endings.',
    greet: ['Short film shoot kar rahe hain. Ek scene mein aa jao?', 'Screening hai SAC pe. Popcorn BYO.'],
    cues: ['🎬 Action', '✂️ Cut', '💡 Lights', '📢 Roll'],
    show: ['Background mein peacock aa gaya, retake!', 'Cinematography toh dekho!', 'Interval kab hai?', 'Festival mein bhejo isko!'],
    welcome: 'Film Club mein welcome! Agla shoot Lotus Pond pe, golden hour mein.',
    badge: 'Film Club Crew',
  },
  {
    id: 'debate', name: 'Debate Club', short: 'DEBATE\nCLUB', kind: 'cultural', icon: '🎙️', color: '#c92a2a', home: 'lt1', venue: 'sac2',
    blurb: 'Parliamentary debates, MUNs, and winning arguments about whose turn it is to buy chai.',
    greet: ['Motion: "This house would ban 8 AM classes." For ya against?', 'Bolna aata hai? Toh aao, sunao.'],
    cues: ['👍 For', '👎 Against', '☝️ Point', '🔔 Time'],
    show: ['Point of information!', 'Speaker ka time khatam!', 'Strong rebuttal!', 'Motion passes!'],
    welcome: 'Debate Club mein swagat! Agla motion: "Mess food is underrated." Prepare karo.',
    badge: 'Debate Club Speaker',
  },
  {
    id: 'photo', name: 'Photography Club', short: 'PHOTOGRAPHY\nCLUB', kind: 'cultural', icon: '📷', color: '#f08c00', home: 'pond', venue: 'sac1',
    blurb: 'Photo walks, golden-hour shoots at the Lotus Pond, and 400 photos of the same peacock.',
    greet: ['Golden hour aa raha hai! Exhibition SAC pe dekhi?', 'Phone camera bhi chalega, nazar chahiye.'],
    cues: ['📷 Click', '🔍 Zoom', '💡 Flash', '🌅 Golden'],
    show: ['Yeh peacock wali photo frame karwao!', 'Rule of thirds, bhai!', 'Exposure perfect hai.', 'Insta pe daalo!'],
    welcome: 'Photography Club mein welcome! P dabao, photo mode mein badge lagega.',
    badge: 'Photo Club Shooter',
  },
];

export const CLUB_TEXT = {
  kind: { tech: 'TECH CLUB', cultural: 'CULTURAL CLUB' },
  talk: (c: ClubDef) => `Talk to ${c.name}`,
  bugPrompt: (c: ClubDef) => `Find the bug · ${c.name}`,
  joinPrompt: (c: ClubDef) => `Join ${c.name}`,
  stagePrompt: (c: ClubDef) => `Jump on stage · ${c.name}`,
  near: (c: ClubDef) => `${c.name} is recruiting. Press I to talk.`,
  quest: {
    blurb: (c: ClubDef) => c.blurb,
    tech: (c: ClubDef) => [`Find the bug at the Lab Building (${c.name})`, `Back to the ${c.name} rep to join`],
    cultural: (c: ClubDef, venue: string) => [`Watch the ${c.name} show at the ${venue}`, `Jump on stage with ${c.name}`],
  },
  start: { tech: 'Take the bug hunt', cultural: 'Catch the show' },
  started: 'Club trial started. Follow the marker!',
  orientation: 'Pehle orientation khatam karo (first-day quests), phir club join karna.',
  step: {
    techBug: 'Bug hunt is at the Lab Building. Marker follow karo.',
    techJoin: 'Bug mil gaya! Ab join kar lo.',
    watch: (venue: string) => `Show is at the ${venue}. Wahan 20 sec ruko.`,
    stage: (venue: string) => `Show dekh liya. Ab stage pe aao, ${venue} pe!`,
  },
  member: 'Member ✅',
  joinBtn: 'Join club',
  badges: 'YOUR CLUB BADGES',
  noBadges: 'No badges yet. Clubs join karo, badge photo mode aur wardrobe mein dikhega.',
  directory: 'ALL CLUBS',
  waypoint: (c: ClubDef) => `Waypoint set: ${c.name}`,
  joined: (c: ClubDef) => `Joined ${c.name}! Badge: ${c.badge}`,
  bug: {
    title: 'FIND THE BUG',
    progress: (i: number, n: number) => `Question ${i} of ${n}`,
    right: 'Sahi pakda! ✅',
    wrong: 'Nope. ❌',
    next: 'Next',
    pass: (k: number, n: number) => `${k}/${n}. Bug hunter! Club rep ko batao.`,
    fail: (k: number, n: number) => `${k}/${n}. Thoda aur practice. Phir try karo!`,
    retry: 'Try again',
    done: 'Done',
  },
  stage: {
    title: 'ON STAGE',
    watch: 'Watch the cues…',
    yours: 'Your turn! Same order.',
    oops: 'Oops, wrong cue! Crowd ne maaf kiya, phir se.',
    pass: 'Crowd goes wild! 🔥',
    keys: 'Keys 1–4 work too',
  },
};
