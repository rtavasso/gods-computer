// The character's own words (Riley's doc, Wellbeing and Art and tone): the
// morning journal, the evening lines, the medication line and the first
// days' control hints. Sincere about the birds and the recovery, never jokey;
// Avian's numbers are drawn by the page itself (ui/copy.ts), not written here.
// Picked deterministically from the state, so the same day reads the same.
import { DAY } from '../numbers.ts';
import { hash01 } from './rng.ts';
import type { BirdsState } from './state.ts';

function pick<T>(s: BirdsState, list: readonly T[], salt: number): T {
  return list[Math.floor(hash01(s.seed, s.day.n * 31 + salt, list.length) * list.length)] ?? list[0]!;
}

function cap(x: string): string {
  return x ? x[0]!.toUpperCase() + x.slice(1) : x;
}

// ------------------------------------------------------------ the morning

const DAY_ONE = [
  'My doctor said to find one thing that gets me outside every day. So: birds.',
  'I bought a bag of millet on the way home. I don’t really know what I’m doing.',
];

/** How the morning starts, by how I'm doing. */
const OPENINGS: Record<'low' | 'lowmid' | 'mid' | 'high', readonly string[]> = {
  low: [
    'Hard to get up today. I went out anyway.',
    'Everything felt heavy this morning.',
    'Slept badly. Made myself sit in the yard.',
    'Didn’t want to get out of bed. Did anyway.',
  ],
  lowmid: [
    'Woke before the alarm, for once.',
    'A grey morning, more in me than in the sky.',
    'Some days are about getting out the door. Today I got out the door.',
    'Made coffee. Sat on the step a while before I could start.',
  ],
  mid: [
    'Up early. I wanted to see who would come.',
    'Felt more like myself today.',
    'Made coffee and actually tasted it.',
    'The yard was loud before I was even dressed.',
  ],
  high: [
    'Woke up looking forward to the yard.',
    'I hummed while the kettle boiled. That’s new.',
    'Up before the alarm, thinking about the birds.',
    'Opened the back door and just stood there listening for a while.',
  ],
};

export function moodBand(level: number): 'low' | 'lowmid' | 'mid' | 'high' {
  return level < 0.28 ? 'low' : level < 0.45 ? 'lowmid' : level < 0.65 ? 'mid' : 'high';
}

const MEDS = ['Lexapro with coffee.', 'Took my Lexapro with breakfast.', 'Lexapro, then coffee on the back step.', 'Lexapro with a glass of water.'];

/** The medication, neutrally (Riley's doc): never a villain, never a joke. */
export function medsLine(s: BirdsState): string {
  if (s.day.n === 1) return 'Lexapro with breakfast, like the bottle says.';
  return pick(s, MEDS, 7);
}

/**
 * Night events become morning lines (NightLog.events): 'first:<label>',
 * 'named:<name>', 'fedNamed:<name>', 'rare:<species name>', 'back:<label>',
 * 'away:<label>', 'fading:<label>', 'nofeed', 'phone', 'flushed'; step 6:
 * 'opened:<building>', 'moved:<label>|<place>', 'office'.
 */
function eventLine(s: BirdsState, e: string, salt: number): string | null {
  const i = e.indexOf(':');
  const kind = i < 0 ? e : e.slice(0, i);
  const who = i < 0 ? '' : e.slice(i + 1);
  switch (kind) {
    case 'first':
      return pick(s, [`Yesterday ${who} ate from my hand. I keep thinking about how light it was.`, `${cap(who)} landed on my hand yesterday and stayed. I didn’t breathe.`], salt);
    case 'named':
      return pick(s, [`I gave a bird a name yesterday: ${who}. It feels like a promise.`, `${who}. I said it out loud a few times before bed.`], salt);
    case 'fedNamed':
      return pick(s, [`${who} came back to my hand yesterday.`, `${who} was there again yesterday, like we had a standing appointment.`], salt);
    case 'rare':
      return `${/^[AEIOU]/i.test(who) ? 'An' : 'A'} ${who} came to my hand yesterday. I still can’t quite believe it.`;
    case 'back':
      return `${cap(who)} is back. I would know that bird anywhere.`;
    case 'away':
      return `${cap(who)} will be gone a while now. The season is turning.`;
    case 'fading':
      return pick(s, [`I haven’t seen ${who} in days. I miss that bird more than I expected.`, `No sign of ${who} lately. I hope it’s just busy somewhere.`], salt);
    case 'nofeed':
      return moodBand(s.mood.level) === 'low' ? 'Nothing landed yesterday. It’s hard not to take it personally.' : 'Nobody came to my hand yesterday. I’ll try again.';
    case 'phone':
      return 'I spent most of yesterday on my phone. I didn’t feel any better for it.';
    case 'flushed':
      return 'I scared off more birds than I fed yesterday. Slower, today.';
    case 'opened':
      return pick(s, [`${cap(who)} is finished. I walked it twice before breakfast.`, `The crew packed up last night: ${who} is open.`], salt);
    case 'moved': {
      const [label, place] = who.split('|');
      return `${cap(label ?? '')} has moved into the ${place ?? 'new'}. I’ll have to go there to see it now.`;
    }
    case 'office':
      return pick(s, ['I spent yesterday at the office. I didn’t see one bird.', 'Another day of permits and grant forms. The birds went on without me.'], salt);
    default:
      return null;
  }
}

/** The morning page's journal lines: how I am, then what last night meant. */
export function morningLines(s: BirdsState): string[] {
  if (s.day.n === 1) return [...DAY_ONE];
  const out = [pick(s, OPENINGS[moodBand(s.mood.level)], 1)];
  const events = s.lastNight?.events ?? [];
  for (const e of events) {
    if (out.length >= 3) break;
    const line = eventLine(s, e, out.length + 2);
    if (line) out.push(line);
  }
  // step 6: Perchance turned up on the phone overnight
  if (s.perchance.installedDay === s.day.n) out.push('There’s an app on my phone I don’t remember installing. Perchance. Bets on birds.');
  return out;
}

// ------------------------------------------------------------ the evening

/** One or two lines about today, for the evening page. */
export function eveningLines(s: BirdsState): string[] {
  const t = s.today;
  const out: string[] = [];
  if (t.office) return [pick(s, ['The office all day. The yard was dark by the time I got home.', 'Desks, forms, phone calls. I didn’t go out once.'], 14)];
  const named = t.named[0];
  if (named) out.push(`Named one today: ${named}.`);
  const fed = t.fed.length;
  if (fed >= 4) out.push(pick(s, ['My arm aches in a good way.', 'So many small weights on my hand today.'], 11));
  else if (fed > 0) out.push(pick(s, ['Something landed and stayed. That counts.', 'A good day, quietly.'], 12));
  else if (t.flushed > 0) out.push('Close, a few times. I moved too fast.');
  else out.push(pick(s, ['A quiet day. I sat with it.', 'Nobody came to my hand. The yard was still nice.'], 13));
  if (fed === 0 && t.phoneTime > Math.max(60, t.handTime)) out.push('Too much of today went into my phone.');
  else if (t.flushed > fed && t.flushed >= 3) out.push('I need to slow my hands down.');
  return out.slice(0, 2);
}

// ------------------------------------------------------------ hints

/**
 * Every control hint, in its keyboard-and-mouse words ([Key] draws as a key
 * cap) and its touch words (src/birds/input.ts "Touch"). Touch has no breath
 * key, so the breath hint has no touch words and isn't shown there.
 */
export const HINTS = {
  putDown: {
    keys: 'Press [Tab] again to put the phone down. Your seed hand drifts while you read',
    touch: 'Let go of the phone to put it down. Your seed hand drifts while you read',
  },
  handOut: {
    keys: 'Press [Space] to hold your seed hand out',
    touch: 'Keep a thumb on the left of the screen to hold your seed hand out',
  },
  steer: {
    keys: 'Move the mouse gently against the drift. Birds hate sudden corrections',
    touch: 'Ease that thumb against the drift. Birds hate sudden corrections',
  },
  raise: {
    keys: 'Hold [W] to raise the phone, slowly. A fast raise scares them',
    touch: 'Hold the camera key to raise the phone, slowly. A fast raise scares them',
  },
  shoot: {
    keys: '[Click] to take the photo. Hold [Shift] first to steady your breath',
    touch: 'Drag on the right to frame, then tap the shutter',
  },
  breath: {
    keys: 'Hold [Shift] to hold your breath: steadier for a few seconds, shakier after',
    touch: null,
  },
  post: {
    keys: 'Press [Tab] to bring the phone close and post on Avian',
    touch: 'Touch the phone’s screen to bring it close and post on Avian',
  },
} as const satisfies Record<string, { keys: string; touch: string | null }>;

const TOUCH_WORDS = new Map<string, string | null>(Object.values(HINTS).map((h) => [h.keys, h.touch]));

/**
 * A hint in touch words, for a player on a touch screen: null when the hint
 * has no touch control (it isn't shown), the hint itself when it names no
 * keys or mouse.
 */
export function touchHint(hint: string): string | null {
  return TOUCH_WORDS.has(hint) ? (TOUCH_WORDS.get(hint) ?? null) : hint;
}

/**
 * Control hints while they're still news, in keyboard-and-mouse words (the
 * page swaps in touchHint() on a touch screen). They follow what's happening
 * now as well as what you've done: nothing about holding the hand out while
 * it's out, the raise once a bird is on it, the shutter once the phone is up,
 * putting the phone away while you read.
 */
export function hints(s: BirdsState): string[] {
  if (s.day.phase !== 'yard') return [];
  const L = s.learned;
  const h = s.hand;
  const p = s.phone;
  const early = s.day.n <= DAY.hintDays + 1;
  const onHand = s.birds.some((b) => b.phase === 'onHand');
  const out: string[] = [];
  if (p.look > 0.5) {
    if (early && L.look <= 2) out.push(HINTS.putDown.keys);
    return out;
  }
  if (!h.out) {
    if (L.out === 0 || (early && onHand)) out.push(HINTS.handOut.keys);
    return out;
  }
  if (L.steer < 40) out.push(HINTS.steer.keys);
  const up = p.raise >= 0.9;
  if (!up && L.shot === 0 && (onHand || (L.raise === 0 && (s.stats.landings > 0 || s.day.t > 90)))) {
    out.push(HINTS.raise.keys);
  }
  if (up && L.shot === 0) out.push(HINTS.shoot.keys);
  if (up && L.shot > 0 && L.breath === 0 && early) out.push(HINTS.breath.keys);
  if (!up && p.raise < 0.1 && L.shot > 0 && L.look === 0 && early) out.push(HINTS.post.keys);
  return out.slice(0, 2);
}
