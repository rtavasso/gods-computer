// Scene 1's dialogue, word for word from the script (draft 4, "Scene 1: God's
// room"), in order. The last line is God's harumph, which the script says is
// shown as a line of text.

export type Speaker = 'MOM' | 'GOD';

export interface Line {
  readonly speaker: Speaker;
  /** A stage direction shown beside the name, e.g. "(through the door)". */
  readonly aside?: string;
  readonly text: string;
  /** Spoken in a voice too big for the house (Mom in her full form). */
  readonly big?: boolean;
  /** Heard through a wall or a floor. */
  readonly muffled?: boolean;
}

export const LINES: readonly Line[] = [
  {
    speaker: 'MOM',
    aside: '(through the door)',
    text: "God! Dinner's almost ready! Are you doing your homework? Why is the door locked?",
  },
  { speaker: 'MOM', text: "You haven't even started!" },
  { speaker: 'GOD', text: 'I was busy…' },
  { speaker: 'MOM', text: 'Doing what?' },
  { speaker: 'GOD', text: "…it's not important." },
  {
    speaker: 'MOM',
    text: 'Ok well this is important. At least make your first universe, and then you can come down to eat. Deal?',
  },
  { speaker: 'GOD', text: 'Fine…' },
  { speaker: 'GOD', text: '*harumph*' },
];

/** Letters per second the text types out at, per speaker. */
export const TYPE_SPEED: Record<Speaker, number> = { MOM: 34, GOD: 22 };

/** The title that may appear and fade during the final zoom. */
export const TITLE = "GOD'S COMPUTER";

// Scenes 5 to 7 (draft 4: "Inside, and a stomach", "The house", "What happened
// while he was away"). God's first line is the script's, word for word. The
// rest fill in what the script leaves to gap 21 and to "PLAYER (finds the
// food, and God eats)": Mom's full form says the one thing angels say, the
// closet and the bathroom get a line each, and Mom calls from somewhere.
export const HOUSE_LINES: readonly Line[] = [
  { speaker: 'GOD', text: "I gotta get some food. I'll just leave this open." },
  { speaker: 'MOM', text: 'BE NOT AFRAID', big: true },
  { speaker: 'GOD', text: 'Sorry! Wrong door!' },
  { speaker: 'GOD', text: "Huh. So that's where the towels went." },
  { speaker: 'GOD', text: 'Oh. Occupied.' },
  { speaker: 'GOD', text: 'Mmm. That hit the spot.' },
  { speaker: 'MOM', aside: '(from somewhere)', text: 'Rinse your plate, honey!' },
];

/** The controls, shown small until God first moves. */
export const WALK_HINT = { keys: 'WASD or arrows to walk', touch: 'Tap the floor to walk' } as const;

/** Universe sizes that bring God's room back the first time one is made (D-053). The first small universe is the opening's own. */
export type NewSize = 'large';

// The room comes back (D-053, Riley's "prob" to call 4): a short scene at the
// desk the first time a new size of universe is made. The script has no words
// for it, so these are the builder's, in the house scenes' manner: God talks
// to himself, and Mom calls from somewhere.
export const NEW_SIZE_LINES: Record<NewSize, readonly Line[]> = {
  large: [
    { speaker: 'GOD', text: "Oh. That's a big one." },
    { speaker: 'MOM', aside: '(from downstairs)', text: 'Are you still on that computer?', muffled: true },
    { speaker: 'GOD', text: "It's homework!" },
    { speaker: 'GOD', text: '…Kind of.' },
  ],
};
