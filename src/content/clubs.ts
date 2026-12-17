/**
 * Campus clubs (D9). `src/systems/clubs.ts` reads this list.
 *
 * The roster, names and blurbs follow the Dean of Students page (refs/features/clubs/web/dean-students-clubs.txt,
 * "22 hobby driven clubs"). Homes, trials, puzzles and lines are game inventions: the owner or club members can fix
 * them through PRs. Same Hinglish/Gujarati campus tone as lines.ts, no real names.
 *
 * - `id`s never change (saves key off them), so renamed clubs keep their old ids (dsc = GDG, drama = Theatres Group…).
 * - `home`: the `Places` id (src/systems/places.ts) where the club's rep stands. The first club at a building stands by
 *   its door; the others get their own corner of it, so their 📍 pins differ. Order in this list decides who gets the door.
 * - `trial`: what you do to join. No trial is "stand somewhere":
 *     - quiz: 3 questions drawn from `questions` (2 right to pass), at the rep. Optional code snippet or chess board.
 *     - stage: repeat a 5-cue sequence with the four `cues` at `venue` (performers show up there), then join at the rep.
 *     - cube / circuit / palette: a small puzzle at the rep.
 *     - photo: take a photo (P) at each of `spots`, then join at the rep.
 */

export type ClubKind = 'tech' | 'cultural' | 'hobby';

export interface QuizQuestion {
  /** Short snippet, shown monospaced. Keep it under ~6 lines so it fits a phone. */
  code?: string;
  lang?: string;
  /** Chess position: 8 strings, rank 8 first, FEN letters (KQRBNP white, kqrbnp black), '.' for empty. */
  board?: string[];
  ask: string;
  options: string[];
  /** Index into `options`. */
  answer: number;
  /** One line shown after answering. */
  why: string;
}

export type ClubTrial =
  | { type: 'quiz'; title: string; questions: QuizQuestion[] }
  | { type: 'stage'; venue: string; cues: [string, string, string, string]; show: string[] }
  | { type: 'cube' }
  | { type: 'circuit' }
  | { type: 'palette' }
  | { type: 'photo'; spots: string[] };

export interface ClubDef {
  id: string;
  name: string;
  /** Two-line name for the standee (use '\n'). */
  short: string;
  kind: ClubKind;
  icon: string;
  color: string;
  home: string;
  /** One line about the club for the club card. */
  blurb: string;
  /** What the rep says when you walk up. */
  greet: string[];
  trial: ClubTrial;
  /** Said when you join. */
  welcome: string;
  /** The badge you get (photo frames and cosmetics read it through `clubBadges()`). */
  badge: string;
}

export const CLUBS: ClubDef[] = [
  // ------------------------------------------------------------------ tech
  {
    id: 'pclub', name: 'Programming Club', short: 'PROGRAMMING\nCLUB', kind: 'tech', icon: '🐞', color: '#1c7ed6', home: 'lab',
    blurb: 'Competitive programming: contests, discussion sessions, and the road to ICPC.',
    greet: ['Codeforces rating kitna hai? Koi baat nahi, sabka zero se shuru hota hai.', 'Ek bug dhoondh ke dikha, phir baat karte hain.'],
    welcome: 'Welcome to Programming Club! Sunday ka contest miss mat karna.',
    badge: 'PClub Debugger',
    trial: { type: 'quiz', title: 'Find the bug', questions: [
      { lang: 'C', code: 'int sum = 0;\nfor (int i = 0; i <= n; i++)\n    sum += a[i];', ask: 'Array a has n elements. Where is the bug?',
        options: ['sum should be long', 'i <= n reads past the end', '+= should be =', 'No bug'], answer: 1, why: 'Off-by-one. a[n] exist hi nahi karta: garbage ya segfault.' },
      { lang: 'C', code: 'if (x = 5) {\n    printf("five");\n}', ask: 'Why does this always print "five"?',
        options: ['= assigns, should be ==', 'Missing semicolon', 'printf needs \\n', 'It doesn\'t'], answer: 0, why: 'Assignment hai, comparison nahi. Raat ke 3 baje ka classic.' },
      { lang: 'C++', code: '// lo, hi can be up to 2e9\nint mid = (lo + hi) / 2;', ask: 'What can go wrong in this binary search?',
        options: ['Should divide by 3', 'lo + hi can overflow int', 'mid must be a double', 'Nothing'], answer: 1, why: 'lo + (hi - lo) / 2 likho. WA on test 37 isi se aata hai.' },
      { lang: 'C', code: 'char *s = malloc(5);\nstrcpy(s, "hello");', ask: 'Find the bug.',
        options: ['malloc needs a cast', 'No room for the \\0', 'Use strcat instead', 'No bug'], answer: 1, why: '"hello" = 5 letters + \\0 = 6 bytes. Buffer overflow, bhai.' },
    ] },
  },
  {
    id: 'dsc', name: 'Google Developer Group', short: 'GOOGLE DEV\nGROUP', kind: 'tech', icon: '🧑‍💻', color: '#2f9e44', home: 'lab',
    blurb: 'GDG on Campus: dev sessions, hands-on workshops, hackathons and open source. Planning "Dev-o-lution".',
    greet: ['Hackathon team mein ek banda kam hai. Tum JavaScript jaante ho?', 'Prod pe bug hai. Help karoge?'],
    welcome: 'GDG mein swagat! Laptop pe sticker lagao, ab tum official ho.',
    badge: 'GDG Dev',
    trial: { type: 'quiz', title: 'Fix the web app', questions: [
      { lang: 'JS', code: 'for (var i = 0; i < 3; i++)\n  setTimeout(() => console.log(i), 0);', ask: 'This prints 3 3 3. Why?',
        options: ['setTimeout is broken', 'var is shared: use let', '0 ms is too short', 'console.log is async'], answer: 1, why: 'var function-scoped hai, teeno callbacks ek hi i dekhte hain. let se 0 1 2.' },
      { lang: 'JS', code: 'if (items.length = 0) {\n  showEmpty();\n}', ask: 'The list is never empty-checked properly. Bug?',
        options: ['= should be ===', 'length is a method', 'showEmpty needs await', 'No bug'], answer: 0, why: 'Yeh length ko 0 kar deta hai. List hi gayab!' },
      { lang: 'JS', code: "const res = fetch('/api/mess');\nconsole.log(res.menu);", ask: 'Why is the menu undefined?',
        options: ['Wrong URL', 'fetch returns a Promise', 'const should be let', 'Mess is closed'], answer: 1, why: 'await fetch(...) aur phir await res.json(). Promise ka menu nahi hota.' },
      { lang: 'JS', code: '[10, 9, 1].sort()', ask: 'What does this return?',
        options: ['[1, 9, 10]', '[1, 10, 9]', '[10, 9, 1]', 'Error'], answer: 1, why: 'Default sort strings ki tarah karta hai. (a, b) => a - b do.' },
    ] },
  },
  {
    id: 'mstc', name: 'MSTC', short: 'MICROSOFT\nSTUDENT TECH', kind: 'tech', icon: '🥽', color: '#5f3dc4', home: 'lab',
    blurb: 'Microsoft Student Technical Club: open source, Hacktoberfest, Winter of Code and Face-off. "I don\'t know" → "I don\'t know yet".',
    greet: ['Hacktoberfest aa raha hai. Pehla PR bhej diya?', 'Git se darr lagta hai? Sabko lagta hai.'],
    welcome: 'MSTC mein welcome! Winter of Code mein milte hain.',
    badge: 'MSTC Open-Sourcerer',
    trial: { type: 'quiz', title: 'Open-source check', questions: [
      { lang: 'shell', code: 'git push\n# ! [rejected] main -> main (fetch first)', ask: 'Your push is rejected. What now?',
        options: ['Pull (or fetch + rebase), then push', 'Delete the repo', 'git push --force on main', 'Rename the branch'], answer: 0, why: 'Remote pe naye commits hain. Pehle pull, phir push. Force push = dushman banana.' },
      { ask: 'You fixed a typo in an open-source repo you don\'t own. Next step?',
        options: ['Email the maintainer the file', 'Fork, branch, open a pull request', 'Push to their main', 'Wait for Hacktoberfest to end'], answer: 1, why: 'Fork → branch → PR. Hacktoberfest ka pehla step yahi hai.' },
      { lang: '.gitignore', code: 'node_modules/\n.env', ask: 'Why are these in .gitignore?',
        options: ['Git can\'t store folders', 'Huge or secret files stay out of the repo', 'They get deleted on commit', 'Faster typing'], answer: 1, why: 'node_modules phir se install ho jaata hai, aur .env mein secrets hain. Repo mein mat daalo.' },
      { lang: 'shell', code: 'git checkout -b feature/login', ask: 'What does this do?',
        options: ['Deletes the login branch', 'Creates a new branch and switches to it', 'Merges login into main', 'Clones the repo'], answer: 1, why: 'Naya branch, aur seedha uspe. main ko saaf rakho.' },
    ] },
  },
  {
    id: 'ieee', name: 'IEEE Student Branch', short: 'IEEE\nSTUDENT BRANCH', kind: 'tech', icon: '🤖', color: '#0b7285', home: 'sac2',
    blurb: 'Robotics workshops, Summer School, Tic-Tech-Toe and i.Fest: bridging students and industry.',
    greet: ['Robot line follow nahi kar raha. Code dekhoge?', 'Soldering aati hai? Nahi? Seekh jaoge.'],
    welcome: 'IEEE family mein welcome! Multimeter apna le aana.',
    badge: 'IEEE Tinkerer',
    trial: { type: 'quiz', title: 'Debug the robot', questions: [
      { lang: 'C', code: 'while (1);\n{\n    blink_led();\n}', ask: 'The LED never blinks. Why?',
        options: ['Stray ; loops forever doing nothing', 'while(1) is illegal', 'LED is reversed', 'No bug'], answer: 0, why: 'Woh semicolon hi poora loop hai. LED wait karti reh jaayegi.' },
      { lang: 'C', code: 'uint8_t i;\nfor (i = 0; i < 300; i++)\n    read_sensor(i);', ask: 'The board hangs here. Why?',
        options: ['300 sensors is too many', 'uint8_t tops out at 255', 'i must start at 1', 'read_sensor is slow'], answer: 1, why: '255 ke baad wapas 0. Loop kabhi khatam nahi hota.' },
      { lang: 'C', code: '#define SQUARE(x) x * x\nint y = SQUARE(a + 1);', ask: 'With a = 2, y is 5, not 9. Why?',
        options: ['Macros can\'t do maths', 'It expands to a + 1 * a + 1', 'int overflow', 'a is a float'], answer: 1, why: 'Brackets lagao: ((x) * (x)). Macro copy-paste karta hai, sochta nahi.' },
      { lang: 'C', code: 'float v = 5 / 2;\nprintf("%f", v);', ask: 'Why does it print 2.000000?',
        options: ['%f rounds down', '5 / 2 is integer division', 'float is too small', 'printf bug'], answer: 1, why: '5.0 / 2 likho. Pehle int division, baad mein float.' },
    ] },
  },
  {
    id: 'ai', name: 'AI Club', short: 'AI\nCLUB', kind: 'tech', icon: '🧠', color: '#7048e8', home: 'cep',
    blurb: 'Hands-on AI: workshops, hackathons, speaker sessions and projects in vision, NLP and deep learning.',
    greet: ['Model train ho raha hai, 3 ghante aur. Tab tak ek quiz?', 'Overfitting aur mess ka khaana, dono se bachna padta hai.'],
    welcome: 'AI Club mein welcome! GPU ka queue lamba hai, patience rakho.',
    badge: 'AI Club Model Trainer',
    trial: { type: 'quiz', title: 'Train the model', questions: [
      { ask: 'Train accuracy 99%, test accuracy 60%. What happened?',
        options: ['Underfitting', 'Overfitting', 'A perfect model', 'Too little training'], answer: 1, why: 'Model ne data ratta maar liya. Regularise karo ya zyada data lao.' },
      { ask: '1% of mails are spam. A model says "not spam" for every mail. Its accuracy?',
        options: ['1%', '50%', '99%', '0%'], answer: 2, why: '99% accurate aur bilkul bekaar. Imbalanced data pe precision/recall dekho.' },
      { ask: 'Which of these is a classification task?',
        options: ['Predicting tomorrow\'s temperature', 'Grouping students without labels', 'Is this photo a peacock or not?', 'Writing a poem'], answer: 2, why: 'Labels ke beech choose karna = classification. Peacock detector ready!' },
      { lang: 'Python', code: 'model.fit(X_test, y_test)\nprint(model.score(X_test, y_test))', ask: 'What is wrong here?',
        options: ['fit needs epochs', 'It trains on the test set', 'score should be predict', 'Nothing'], answer: 1, why: 'Test set pe train karoge toh score jhooth bolega. Data leakage!' },
    ] },
  },
  {
    id: 'cins', name: 'CINS Club', short: 'CINS\nCYBER SECURITY', kind: 'tech', icon: '🛡️', color: '#364fc7', home: 'lt2',
    blurb: 'Cyber Information and Network Security: Capture The Flag, hands-on workshops, staying safe online.',
    greet: ['Tumhara password "daiict@123" toh nahi hai na?', 'CTF khela hai kabhi? Flag dhoondhna hai bas.'],
    welcome: 'CINS mein welcome! Pehla rule: link pe click karne se pehle socho.',
    badge: 'CINS Flag Hunter',
    trial: { type: 'quiz', title: 'Capture the flag', questions: [
      { ask: 'Mail from "dau-helpdesk@gmaill.com": "Reset your Moodle password here". The red flag?',
        options: ['It mentions Moodle', 'The misspelled sender domain', 'It has a link', 'It is in English'], answer: 1, why: 'gmaill.com? Asli helpdesk aisa nahi likhta. Phishing!' },
      { ask: 'Which password is strongest?',
        options: ['daiict@123', 'Password!', 'correct-horse-battery-staple-42', '12345678'], answer: 2, why: 'Lamba passphrase > chhota "complex" password. Length jeetti hai.' },
      { lang: 'Python', code: "q = \"SELECT * FROM users WHERE name = '\" + name + \"'\"", ask: 'What attack does this allow?',
        options: ['XSS', 'SQL injection', 'DDoS', 'Phishing'], answer: 1, why: "name = ' OR '1'='1 aur saare users tumhare. Parameterised queries use karo." },
      { code: 'ZmxhZ3toZWxsb30=', lang: 'found in a CTF', ask: 'What is your first guess?',
        options: ['Base64: decode it', 'A hash: give up', 'Already the final flag', 'Binary'], answer: 0, why: '= padding wala Base64. Decode karo: flag{hello}.' },
    ] },
  },
  {
    id: 'ehc', name: 'Electronics Hobby Club', short: 'ELECTRONICS\nHOBBY CLUB', kind: 'tech', icon: '🔌', color: '#e67700', home: 'ltparking',
    blurb: 'EHC: Arduino, Raspberry Pi and NodeMCU sessions, RC car races, drones and open projects.',
    greet: ['RC car race yahin parking mein hoti hai. Circuit samajhte ho?', 'LED jal nahi rahi. Wiring dekhoge?'],
    welcome: 'EHC mein welcome! Agle hafte drone banayenge.',
    badge: 'EHC Circuit Wizard',
    trial: { type: 'circuit' },
  },
  {
    id: 'research', name: 'Research Club', short: 'RESEARCH\nCLUB', kind: 'tech', icon: '🔬', color: '#0c8599', home: 'rc',
    blurb: 'Papers, tech talks and interdisciplinary projects: building a research culture at DAU.',
    greet: ['Paper padha? Abstract nahi, poora.', 'Hypothesis hai? Toh test karo.'],
    welcome: 'Research Club mein welcome! Reading group har Thursday.',
    badge: 'Research Club Reviewer',
    trial: { type: 'quiz', title: 'Peer review', questions: [
      { ask: 'A study: students who drink more chai get higher grades. Conclusion?',
        options: ['Chai makes you smarter', 'Correlation, not proof of cause', 'Ban chai', 'Grades cause chai'], answer: 1, why: 'Shaayad late-night padhai dono badhaati hai. Correlation ≠ causation.' },
      { ask: 'Your new model beats the baseline on one random seed. Next step?',
        options: ['Publish now', 'Run several seeds and report the spread', 'Change the baseline', 'Delete the baseline'], answer: 1, why: 'Ek seed = ek lucky din. Mean ± std dikhao.' },
      { ask: 'Before writing your paper, you should first…',
        options: ['Pick a fancy title', 'Read the related work', 'Make the slides', 'Choose a font'], answer: 1, why: 'Pehle dekho kisi ne already toh nahi kiya. Literature review!' },
      { ask: 'A survey on mess food is posted only in the gym group. Problem?',
        options: ['Too many questions', 'Sampling bias', 'It is anonymous', 'Nothing'], answer: 1, why: 'Gym waale protein maangenge. Sample poore campus ka hona chahiye.' },
    ] },
  },
  // ------------------------------------------------------------------ cultural
  {
    id: 'music', name: 'Music Club', short: 'MUSIC\nCLUB', kind: 'cultural', icon: '🎸', color: '#e8590c', home: 'sac1',
    blurb: 'Jam sessions, live performances and workshops. Singer, instrumentalist or just a listener: all welcome.',
    greet: ['Jamming session hai OAT pe. Aaoge?', 'Gaana aata hai? Bathroom singer bhi chalega.'],
    welcome: 'Music Club mein swagat! Kal jam session, capo leke aana.',
    badge: 'Music Club Jammer',
    trial: { type: 'stage', venue: 'oat', cues: ['🥁 Dhol', '🎸 Strum', '🎹 Keys', '🎤 Sing'], show: ['Once more! Once more!', 'Wonderwall mat bajana please.', 'Dhol ki awaaz Gandhinagar tak!', 'Encore!'] },
  },
  {
    id: 'dance', name: 'Dance Club (DADC)', short: 'DANCE CLUB\n(DADC)', kind: 'cultural', icon: '💃', color: '#d6336c', home: 'sac2',
    blurb: 'DADC, the official dance club: solo and group performances, and the Teacher\'s Day show for freshers.',
    greet: ['Practice OAT pe hai. Dekh ke seekh lo, phir stage pe!', 'Two left feet? Perfect, ek left aur ek right sikhayenge.'],
    welcome: 'DADC mein welcome! Practice raat 9 baje, late aaye toh 20 push-ups.',
    badge: 'DADC Crew',
    trial: { type: 'stage', venue: 'oat', cues: ['👈 Left', '👉 Right', '👏 Clap', '🌀 Spin'], show: ['Kya step hai yaar!', 'Synapse ka opening yahi hoga.', 'Hook step! Hook step!', 'Waltz winners!'] },
  },
  {
    id: 'khelaiya', name: 'Khelaiya Club', short: 'KHELAIYA\nCLUB', kind: 'cultural', icon: '🪘', color: '#c2255c', home: 'ground',
    blurb: 'Garba performance club: competitions like Naach and Waltz, workshops, and garba nights for everyone.',
    greet: ['Garba aata hai? Navratri se pehle seekh lo!', 'Ek taali, do taali… bas, aa gaya!'],
    welcome: 'Khelaiya mein swagat! Navratri pe pehli line mein tum.',
    badge: 'Khelaiya Garba Star',
    trial: { type: 'stage', venue: 'ground', cues: ['👏 Taali', '🔄 Ghoomar', '🪘 Dhol', '💃 Garba'], show: ['Dakla! Dakla!', 'Ek aur round!', 'Navratri vibes!', 'Dhol ki thaap pe!'] },
  },
  {
    id: 'drama', name: 'DAU Theatres Group', short: 'DAU THEATRES\nGROUP', kind: 'cultural', icon: '🎭', color: '#862e9c', home: 'lt1',
    blurb: 'Mono act, street play, stage play and mime. Synapse street-play winners since 2021.',
    greet: ['Nukkad natak hai aaj. Ek extra actor chahiye.', 'Rona aata hai on cue? Exam result yaad kar lo.'],
    welcome: 'Theatres Group mein swagat! Script kal milegi, dialogues aaj se yaad karo.',
    badge: 'Theatres Group Star',
    trial: { type: 'stage', venue: 'oat', cues: ['😮 Gasp', '😂 Laugh', '😢 Cry', '🙇 Bow'], show: ['Wah! Wah!', 'Mime mein bhi itna drama!', 'Ending mein twist tha!', 'Standing ovation!'] },
  },
  {
    id: 'film', name: 'Film Club', short: 'FILM\nCLUB', kind: 'cultural', icon: '🎬', color: '#495057', home: 'oat',
    blurb: 'Screenings for cinephiles, sports fans and anime lovers, live matches on the OAT, and Picture Perfect at Synapse.',
    greet: ['Screening hai OAT pe. Popcorn BYO.', 'Emoji se movie guess karoge?'],
    welcome: 'Film Club mein welcome! "We\'ll see you in the movies."',
    badge: 'Film Club Cinephile',
    trial: { type: 'quiz', title: 'Picture Perfect', questions: [
      { ask: 'Guess the film: 🚢🧊💔', options: ['Titanic', 'Frozen', 'Jaws', 'Life of Pi'], answer: 0, why: 'Titanic. Door pe jagah thi, bas.' },
      { ask: 'Guess the film: 🦁👑🌅', options: ['Madagascar', 'The Lion King', 'The Jungle Book', 'Zootopia'], answer: 1, why: 'The Lion King. Hakuna matata!' },
      { ask: 'Guess the film: 🏏🌧️📜 (a village bets its tax on a match)', options: ['Lagaan', '83', 'Iqbal', 'Dhoni'], answer: 0, why: 'Lagaan! Ek match, teen saal ka lagaan.' },
      { ask: 'Guess the film: 🎓🎓🎓 "All is well"', options: ['Chhichhore', '3 Idiots', 'Dil Chahta Hai', 'Rang De Basanti'], answer: 1, why: '3 Idiots. Engineering college ka anthem.' },
      { ask: 'Guess the film: 🧙‍♂️💍🌋', options: ['Harry Potter', 'The Lord of the Rings', 'Narnia', 'Frozen'], answer: 1, why: 'One ring to rule them all. Mount Doom tak walk!' },
    ] },
  },
  {
    id: 'photo', name: 'PMMC', short: 'PMMC\nPHOTO + FILM', kind: 'cultural', icon: '📷', color: '#f08c00', home: 'pond',
    blurb: 'Photography and Movie Making Club: photowalks, workshops on shooting and editing, and campus life on camera.',
    greet: ['Photowalk chal raha hai. Camera nikalo!', 'Phone camera bhi chalega, nazar chahiye.'],
    welcome: 'PMMC mein welcome! Teen shots, teen spots: tum ready ho.',
    badge: 'PMMC Shooter',
    trial: { type: 'photo', spots: ['pond', 'oat', 'gate'] },
  },
  {
    id: 'radio', name: 'The Radio Club', short: 'THE RADIO\nCLUB', kind: 'cultural', icon: '📻', color: '#9c36b5', home: 'sac1',
    blurb: 'Podcasts, poems and stories, a nine-day Navratri series, Vaani performance night and the Commentator Cup.',
    greet: ['Mic check, 1, 2… tum bologe aaj?', 'Commentator Cup ka trial hai. Awaaz mein dum hai?'],
    welcome: 'Radio Club mein welcome! On air jaane ke liye ready raho.',
    badge: 'Radio Club RJ',
    trial: { type: 'stage', venue: 'sac1', cues: ['🎙️ Mic', '🎚️ Fade', '🎵 Jingle', '📻 On air'], show: ['Vaani night pe milte hain!', 'Navratri podcast, part 9!', 'Commentary toh kamaal!', 'Volume badhao!'] },
  },
  {
    id: 'muse', name: 'Muse', short: 'MUSE\nDESIGN CLUB', kind: 'cultural', icon: '🎨', color: '#e64980', home: 'tulip',
    blurb: 'The designing club: a pool of designers sharing ideas, feedback and a good support network for creative people.',
    greet: ['Poster ka palette fix karna hai. Aankh achhi hai?', 'Kerning dekh ke dard hota hai? Tum hamare jaise ho.'],
    welcome: 'Muse mein welcome! Figma file share kar dete hain.',
    badge: 'Muse Designer',
    trial: { type: 'palette' },
  },
  // ------------------------------------------------------------------ literary & hobby
  {
    id: 'debate', name: 'The Debating Society', short: 'DEBATING\nSOCIETY', kind: 'hobby', icon: '🎙️', color: '#c92a2a', home: 'cep',
    blurb: 'DebSoc: British and Asian Parliamentary debates, MUNs, Shipwreck, and outstation competitions.',
    greet: ['Motion: "This house would ban 8 AM classes." For ya against?', 'Bolna aata hai? Toh aao, sunao.'],
    welcome: 'DebSoc mein swagat! Agla motion: "Mess food is underrated." Prepare karo.',
    badge: 'DebSoc Speaker',
    trial: { type: 'quiz', title: 'Rebuttal round', questions: [
      { ask: 'Motion: "Ban 8 AM classes." Opponent: "Early classes build discipline." Best rebuttal?',
        options: ['You are wrong', 'Discipline comes from habits, not sleepy lectures nobody remembers', '8 AM is too early', 'My friend agrees with me'], answer: 1, why: 'Unke point ko address karo, insult nahi. Reason do.' },
      { ask: 'What is an ad hominem?',
        options: ['Attacking the person, not the argument', 'A closing speech', 'Quoting data', 'A point of information'], answer: 0, why: 'Banda nahi, baat ko kaato.' },
      { ask: 'How many teams are there in a British Parliamentary debate?',
        options: ['2', '3', '4', '6'], answer: 2, why: 'Chaar teams: Opening Govt, Opening Opp, Closing Govt, Closing Opp.' },
      { ask: '"Everyone eats at the cafeteria, so it must be good." The flaw?',
        options: ['Appeal to popularity', 'Strawman', 'Too short', 'No flaw'], answer: 0, why: 'Bandwagon. Sab jaate hain kyunki option kam hai!' },
    ] },
  },
  {
    id: 'press', name: 'Press Club', short: 'PRESS\nCLUB', kind: 'hobby', icon: '📰', color: '#343a40', home: 'rc',
    blurb: 'The journalism cell: News & Nonsense, the Entelechy magazine, and story and poetry contests.',
    greet: ['News & Nonsense ke liye story chahiye. Kuch scoop hai?', 'Likhna pasand hai? Deadline se darr?'],
    welcome: 'Press Club mein welcome! Pehla article Friday tak.',
    badge: 'Press Club Reporter',
    trial: { type: 'quiz', title: 'Fact-check desk', questions: [
      { ask: 'Headline: "Campus to close forever!!!" Source: one WhatsApp forward. You…',
        options: ['Publish it fast', 'Check the official notice first', 'Add more !!!', 'Share it in 5 groups'], answer: 1, why: 'Pehle verify, phir publish. Forward ≠ source.' },
      { ask: 'Spot the error: "Over 5,000 students came, many of who danced."',
        options: ['5,000 should be in words', '"who" should be "whom"', '"came" is slang', 'No error'], answer: 1, why: '"many of whom". Grammar police ka badge pakka.' },
      { ask: 'What goes in the first line of a news report?',
        options: ['A joke', 'The key facts: who, what, when', 'The writer\'s name', 'A poem'], answer: 1, why: 'Inverted pyramid: sabse zaroori baat sabse pehle.' },
      { ask: 'Interviewing a professor for the newsletter. Best question?',
        options: ['Yes or no: is your course hard?', 'What made you choose this field?', 'Can you increase my grade?', 'Do you like the mess?'], answer: 1, why: 'Open question = achha quote.' },
    ] },
  },
  {
    id: 'headrush', name: 'Headrush', short: 'HEADRUSH\nQUIZ CLUB', kind: 'hobby', icon: '❓', color: '#f59f00', home: 'lt3',
    blurb: 'The quizzing club: regular quizzes on everything, I.Quiz, and quizzes all through Synapse.',
    greet: ['Buzzer ready? Pehla sawaal aa raha hai.', 'Trivia ka shauk hai? Aao, dimaag lagao.'],
    welcome: 'Headrush mein welcome! Agla I.Quiz tumhara.',
    badge: 'Headrush Quizzer',
    trial: { type: 'quiz', title: 'Rapid fire', questions: [
      { ask: 'Which planet is called the Red Planet?', options: ['Venus', 'Mars', 'Jupiter', 'Mercury'], answer: 1, why: 'Mars. Iron oxide wali dhool. Warm-up tha!' },
      { ask: 'Gandhinagar is the capital of which state?', options: ['Rajasthan', 'Maharashtra', 'Gujarat', 'Goa'], answer: 2, why: 'Gujarat. Tum abhi wahi khade ho!' },
      { ask: 'Who wrote "Romeo and Juliet"?', options: ['Charles Dickens', 'William Shakespeare', 'Jane Austen', 'Mark Twain'], answer: 1, why: 'Shakespeare. Theatres Group se poochho.' },
      { ask: 'How many players does a cricket team field at once?', options: ['9', '10', '11', '12'], answer: 2, why: '11. Concours mein gin lena.' },
      { ask: 'What does "www" stand for?', options: ['World Wide Web', 'Wide Web World', 'Web Wide World', 'World Web Window'], answer: 0, why: 'World Wide Web. Tim Berners-Lee, 1989.' },
    ] },
  },
  {
    id: 'business', name: 'Business Club', short: 'BUSINESS\nCLUB', kind: 'hobby', icon: '💼', color: '#2b8a3e', home: 'cafeteria',
    blurb: 'Business ideas, trends and strategy: workshops, competitions and a hub for budding entrepreneurs.',
    greet: ['Chai stall ka business plan hai. Maths aati hai?', 'Startup idea hai? Pehle unit economics.'],
    welcome: 'Business Club mein welcome! Pitch deck kal tak.',
    badge: 'Business Club Founder',
    trial: { type: 'quiz', title: 'Run the stall', questions: [
      { ask: 'Chai costs ₹6 to make and sells for ₹10. Profit on 50 cups?', options: ['₹200', '₹300', '₹500', '₹160'], answer: 0, why: '(10 − 6) × 50 = ₹200. Kaka approves.' },
      { ask: 'The price goes up and fewer people buy. This is…', options: ['The law of demand', 'Inflation', 'A monopoly', 'Marketing'], answer: 0, why: 'Demand curve neeche jaata hai. Maggi ₹50 ki karo, dekho.' },
      { ask: 'In startups, what is an "MVP"?', options: ['Most Valuable Player', 'Minimum Viable Product', 'Maximum Value Price', 'Main Vendor Plan'], answer: 1, why: 'Chhota version banao, users se seekho.' },
      { ask: 'Rent is ₹3,000 a month and each Maggi makes ₹4 profit. Maggis to break even?', options: ['500', '600', '750', '1,000'], answer: 2, why: '3,000 ÷ 4 = 750. Uske baad sab profit.' },
    ] },
  },
  {
    id: 'chess', name: 'Chess Club', short: 'CHESS\nCLUB', kind: 'hobby', icon: '♟️', color: '#212529', home: 'sac2',
    blurb: 'The hub for chess on campus: tournaments, fun events, and lessons for new players.',
    greet: ['Ek game? Blitz, 3 minute.', 'Mate in one dhoondh sakte ho?'],
    welcome: 'Chess Club mein welcome! Friday blitz night, board le aana.',
    badge: 'Chess Club Tactician',
    trial: { type: 'quiz', title: 'Mate in one', questions: [
      { board: ['......k.', '.....ppp', '........', '........', '........', '........', '.....PPP', 'R.....K.'],
        ask: 'White to move. Find mate in one.', options: ['Ra7', 'Ra8#', 'Kf2', 'Rf1'], answer: 1, why: 'Back-rank mate! Pawns ne apne raja ko hi band kar diya.' },
      { board: ['r.bqkb.r', 'pppp.ppp', '..n..n..', '....p..Q', '..B.P...', '........', 'PPPP.PPP', 'RNB.K.NR'],
        ask: 'White to move. Find mate in one.', options: ['Qxe5+', 'Bxf7+', 'Qxf7#', 'Qh6'], answer: 2, why: 'Scholar\'s mate. Bishop queen ko cover kar raha hai, raja kuch nahi kar sakta.' },
      { board: ['......rk', '......pp', '........', '......N.', '........', '........', '.....PPP', '......K.'],
        ask: 'White to move. Find mate in one.', options: ['Nf7#', 'Nxh7', 'Ne6', 'Nh3'], answer: 0, why: 'Smothered mate! Raja apne hi pieces mein phas gaya.' },
    ] },
  },
  {
    id: 'cubing', name: 'Cubing Club', short: 'CUBING\nCLUB', kind: 'hobby', icon: '🧊', color: '#1971c2', home: 'sac1',
    blurb: 'Rubik\'s cube mosaics, intra-college and global competitions, and workshops to get faster.',
    greet: ['Cube solve kar sakte ho? Ek face se shuru karo.', 'Sub-20 seconds? Abhi nahi, par jaldi.'],
    welcome: 'Cubing Club mein welcome! Mosaic ke liye 200 cubes chahiye, tum bhi lagao.',
    badge: 'Cubing Club Speedcuber',
    trial: { type: 'cube' },
  },
];

export const CLUB_TEXT = {
  kind: { tech: 'TECH CLUB', cultural: 'CULTURAL CLUB', hobby: 'LITERARY & HOBBY CLUB' },
  talk: (c: ClubDef) => `Talk to ${c.name}`,
  joinPrompt: (c: ClubDef) => `Join ${c.name}`,
  trialPrompt: (c: ClubDef, title: string) => `${title} · ${c.name}`,
  stagePrompt: (c: ClubDef) => `Jump on stage · ${c.name}`,
  photoPrompt: (spot: string) => `📷 Shoot the ${spot} for PMMC`,
  /** Trial names for the non-quiz types (quiz trials carry their own title). */
  title: { cube: 'Solve the cube face', circuit: 'Light the LEDs', palette: 'Match the palette' },
  quest: {
    trial: (title: string, place: string) => `${title} at the ${place}`,
    stage: (c: ClubDef, venue: string) => `Perform with ${c.name} at the ${venue}`,
    photo: (spot: string) => `Shoot the ${spot} for PMMC (press P there)`,
    join: (c: ClubDef, home: string) => `Back to the ${c.name} rep at the ${home} to join`,
  },
  start: 'Start the trial',
  started: 'Club trial started. Follow the marker!',
  next: (text: string) => `Next: ${text}`,
  member: 'Member ✅',
  badges: 'YOUR CLUB BADGES',
  noBadges: 'No badges yet. Clubs join karo, badge photo mode aur wardrobe mein dikhega.',
  directory: 'ALL CLUBS',
  waypoint: (c: ClubDef) => `Waypoint set: ${c.name}`,
  /** The Clubs button / K popup: every club and its quest. */
  panel: {
    kicker: 'CLUBS',
    title: 'Join a club',
    intro: '22 clubs, har ek ka chhota trial. Start dabao, marker follow karo, badge lo.',
    tech: 'Tech clubs',
    cultural: 'Cultural clubs',
    hobby: 'Literary & hobby clubs',
    notStarted: 'Not started',
    step: (i: number, n: number, text: string) => (n > 1 ? `Step ${i}/${n}: ${text}` : text),
    member: (badge: string) => `✅ Member · ${badge}`,
    start: 'Start',
    track: 'Track',
    locked: 'Pehle orientation khatam karo (first-day quests), phir club trials khulenge.',
    count: (joined: number, n: number) => `${joined}/${n} joined`,
  },
  joined: (c: ClubDef) => `Joined ${c.name}! Badge: ${c.badge}`,
  quiz: {
    progress: (i: number, n: number) => `Question ${i} of ${n}`,
    right: 'Sahi! ✅',
    wrong: 'Nope. ❌',
    next: 'Next',
    pass: (k: number, n: number) => `${k}/${n}. Pass! Club mein swagat.`,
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
  cube: {
    help: 'Tap ▼ to roll a column down. Make every row a single colour.',
    moves: (n: number) => `Moves: ${n}`,
    solved: 'Solved! Mosaic team mein jagah pakki.',
  },
  circuit: {
    help: 'Each switch flips the LEDs it\'s wired to (the dots). Light all three.',
    solved: 'Sab LED on! Ab drone ki baari.',
  },
  palette: {
    memo: 'Remember this palette…',
    help: 'Tap a swatch to change its colour, then Check.',
    check: 'Check',
    peek: 'Peek again',
    wrong: (k: number) => `${k}/4 right. Ek baar aur!`,
    solved: 'Pixel-perfect. Muse approves. 🎨',
  },
  photo: {
    shot: (spot: string, left: number) => (left ? `Nice shot of the ${spot}! ${left} more to go.` : 'Nice shot! Back to the PMMC rep to join.'),
  },
};
