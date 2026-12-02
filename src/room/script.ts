// Scene 1's dialogue, word for word from the script (draft 4, "Scene 1: God's
// room"), in order. The last line is God's harumph, which the script says is
// shown as a line of text.

export type Speaker = 'MOM' | 'GOD';

export interface Line {
  readonly speaker: Speaker;
  /** A stage direction shown beside the name, e.g. "(through the door)". */
  readonly aside?: string;
  readonly text: string;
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
