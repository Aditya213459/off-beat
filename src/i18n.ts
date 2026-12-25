// UI chrome translations (EN / Hindi / Hinglish).
// Game questions ship in English in this release — translating content
// properly (not word-for-word UI) is tracked as a known limitation.

export type Lang = 'en' | 'hi' | 'hinglish';

const DICT: Record<string, Record<Lang, string>> = {
  tagline: {
    en: 'The multiplayer knowledge party game where odd answers win.',
    hi: 'मल्टीप्लेयर ज्ञान पार्टी गेम — जहाँ अलग जवाब जीतता है।',
    hinglish: 'Multiplayer knowledge party game — jahan alag jawab jeet-ta hai.',
  },
  playFriends: { en: 'Play with friends', hi: 'दोस्तों के साथ खेलें', hinglish: 'Doston ke saath khelo' },
  joinRoom: { en: 'Join a room', hi: 'रूम जॉइन करें', hinglish: 'Room join karo' },
  daily: { en: 'Daily game', hi: 'डेली गेम', hinglish: 'Daily game' },
  solo: { en: 'Solo practice', hi: 'सोलो प्रैक्टिस', hinglish: 'Solo practice' },
  quick: { en: 'Quick match', hi: 'क्विक मैच', hinglish: 'Quick match' },
  howto: { en: 'How to play', hi: 'कैसे खेलें', hinglish: 'Kaise khelein' },
  settings: { en: 'Settings', hi: 'सेटिंग्स', hinglish: 'Settings' },
  stats: { en: 'Statistics', hi: 'आँकड़े', hinglish: 'Statistics' },
  characters: { en: 'Characters', hi: 'कैरेक्टर', hinglish: 'Characters' },
  ready: { en: 'Ready', hi: 'तैयार', hinglish: 'Ready hoon' },
  notReady: { en: 'Not ready', hi: 'तैयार नहीं', hinglish: 'Abhi ready nahi' },
  start: { en: 'Pull the lever — start match', hi: 'लीवर खींचो — मैच शुरू', hinglish: 'Lever kheecho — match shuru' },
  copyInvite: { en: 'Copy invite link', hi: 'इनवाइट लिंक कॉपी करें', hinglish: 'Invite link copy karo' },
  roomCode: { en: 'Room code', hi: 'रूम कोड', hinglish: 'Room code' },
  submit: { en: 'Lock it in', hi: 'लॉक करो', hinglish: 'Lock kar do' },
  lockedIn: { en: 'Locked in', hi: 'लॉक हो गया', hinglish: 'Lock ho gaya' },
  waiting: { en: 'Waiting for everyone…', hi: 'सबका इंतज़ार हो रहा है…', hinglish: 'Sabka wait ho raha hai…' },
  rematch: { en: 'Rematch', hi: 'फिर खेलें', hinglish: 'Phir khelo' },
  backLobby: { en: 'Back to lobby', hi: 'लॉबी में वापस', hinglish: 'Lobby wapas' },
  leave: { en: 'Leave room', hi: 'रूम छोड़ें', hinglish: 'Room chhodo' },
  name: { en: 'Display name', hi: 'नाम', hinglish: 'Naam' },
  powerups: { en: 'Power-ups', hi: 'पावर-अप्स', hinglish: 'Power-ups' },
  round: { en: 'Round', hi: 'राउंड', hinglish: 'Round' },
  final: { en: 'FINAL ROUND — scores x2', hi: 'आखिरी राउंड — स्कोर x2', hinglish: 'Last round — score x2' },
};

export function t(lang: Lang | string | undefined, key: string): string {
  const l = (lang === 'hi' || lang === 'hinglish') ? lang : 'en';
  return DICT[key]?.[l] ?? DICT[key]?.en ?? key;
}

// Contextual microcopy (friendly version; can be switched off).
export const MICROCOPY = {
  loading: ['Locating your remaining brain cells.', 'Warming up the question machine…', 'Shuffling the odd answers…'],
  correct: ['Okay, professor.', 'Suspiciously intelligent.', 'That one even impressed us.', 'Bookmarked in the brain palace.'],
  wrong: ['Interesting theory.', 'A bold stance. Wrong, but bold.', 'The answer sends its regards.'],
  duplicate: ['Two minds. One brain cell.', 'Great minds think alike. Unfortunately for your score.', 'The hive mind strikes.'],
  lastSecond: ['That was unnecessarily dramatic.', 'Cutting it fine, legend.'],
  waiting: ['Someone is taking their sweet time.', 'Drumroll intensifies…', 'One brain is still buffering.'],
  winner: ['Unfortunately, you\u2019re a genius.', 'Somehow, scientifically, the smartest here.'],
  rematch: ['Settle this properly.', 'Run it back. Pride is on the line.'],
  unique: ['Beautifully alone. Nobody else said that.', 'Certified odd mind.'],
};
export const pickLine = (lines: string[]) => lines[Math.floor(Math.random() * lines.length)];
