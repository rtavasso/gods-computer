// What the islanders say, and what saying something back does. A dialog is
// an NPC and a node; the words are worked out from the state, so they follow
// the quest and the rules God has been changing.
import { QUEST, SKILL_NAMES } from './data.sim.ts';
import { countItem, removeItem, say, skillLevel, type Rules, type TwState } from './rules.sim.ts';
import { NPCS } from './world.sim.ts';

export interface DialogOption {
  label: string;
  /** Another node, or an effect: !bank, !store, !accept, !logs, !bracket, !end. */
  go: string;
}
export interface DialogView {
  speaker: string;
  text: string;
  options: DialogOption[];
}

/** Lines the islanders use when God has just changed one of the world's rules. */
export const GOSSIP: Record<string, string> = {
  XP_RATE: 'Everyone’s learning so fast lately. My nephew picked up smithing in an afternoon.',
  RESPAWN: 'Trees have been growing back awfully fast lately. Hesk swears he saw one sprout.',
  INVENTORY: 'Folk are carrying the strangest amounts in their packs these days. Where do they put it all?',
};
const IDLE: Record<string, string[]> = {
  banker: ['Your belongings are safe with us. We’ve never lost a single log.', 'Odo counts everything twice. I count it three times.'],
  shopkeeper: ['Tools, nets, a bit of food. Everything an islander needs.', 'Sell me your hides and logs. I pay less when I’m already full of them, mind.'],
  keeper: ['The beacon keeps the ships honest and the fog out of the cove.'],
  smith: ['Copper and tin make bronze. Iron needs a steady hand. Steel needs coal from the golems’ plateau.', 'Bring me bars and a hammer and the anvil will teach you the rest.'],
  cook: ['Range or open fire, it’s all heat. The range just forgives you more.', 'Silverfin for beginners, char once you’ve stopped burning things.'],
  fisher: ['Nets in the shallows by the docks. Char in the river pools. Spinefish off the south-east point, if you can afford a harpoon.'],
  woodsman: ['Pine for practice. The oaks are west of here and north across the river. Ash grows on the northern slopes.', 'An axe of iron chops truer than bronze. Steel, truer still.'],
};

function gossipLine(s: TwState): string | null {
  if (!s.gossip || s.tick - s.gossip.tick > 6000) return null;
  return GOSSIP[s.gossip.id] ?? null;
}

export function dialogView(s: TwState, npcIndex: number, node: string, cap: number): DialogView | null {
  const n = NPCS[npcIndex];
  if (!n) return null;
  const bye: DialogOption = { label: 'Goodbye.', go: '!end' };
  // Villagers are told apart by who they are (Bram is the smith, Nessa the cook...).
  const kind = n.type === 'villager' ? n.id : n.type;
  const idle = IDLE[kind] ?? ['Lovely weather for it.'];
  const chat = (): DialogView => ({ speaker: n.name, text: gossipLine(s) ?? idle[s.tick % idle.length]!, options: [bye] });
  switch (kind) {
    case 'banker':
      if (node === 'chat') return chat();
      return { speaker: n.name, text: 'Good day. Would you like to use your bank?', options: [{ label: 'Open my bank.', go: '!bank' }, { label: 'Heard any news?', go: 'chat' }, bye] };
    case 'shopkeeper':
      if (node === 'chat') return chat();
      return { speaker: n.name, text: 'Welcome to Pell’s. Tools, bait and fair prices.', options: [{ label: 'Let’s trade.', go: '!store' }, { label: 'Heard any news?', go: 'chat' }, bye] };
    case 'keeper':
      return keeper(s, n.name, node, cap);
    case 'smith':
      if (s.quest === 2 && node === 'start')
        return { speaker: n.name, text: 'A bracket for the beacon? Two bronze bars on my anvil, and you’ll want Smithing 5. Copper and tin from the east hills; the furnace is right here.', options: [{ label: 'Thanks.', go: '!end' }] };
      return node === 'start' ? { speaker: n.name, text: 'Hot work. What do you need?', options: [{ label: 'Any advice?', go: 'chat' }, bye] } : chat();
    default:
      return node === 'start' ? { speaker: n.name, text: gossipLine(s) ?? idle[0]!, options: [{ label: 'Tell me more.', go: 'chat' }, bye] } : chat();
  }
}

function keeper(s: TwState, name: string, node: string, cap: number): DialogView {
  const bye: DialogOption = { label: 'Goodbye.', go: '!end' };
  switch (s.quest) {
    case 0:
      if (node === 'why')
        return {
          speaker: name,
          text: 'Five oak logs to get her going; pine burns too fast. The storm cracked the brazier’s collar, so I’ll need a bronze bracket too. Then she wants lighting.',
          options: [{ label: 'I’ll do it.', go: '!accept' }, { label: 'Not right now.', go: '!end' }],
        };
      return {
        speaker: name,
        text: 'The beacon’s been dark since the storm. Without it the fog sits on the tide cove, and nothing gets in or out. Something in there likes it that way.',
        options: [{ label: 'Can I help?', go: 'why' }, bye],
      };
    case 1: {
      const have = countItem(s, QUEST.logs);
      if (have >= QUEST.logCount) return { speaker: name, text: 'Are those oak logs I see?', options: [{ label: `Here are ${QUEST.logCount} oak logs.`, go: '!logs' }, bye] };
      return { speaker: name, text: `Five oak logs, mind. You have ${have}. Oaks grow west of the village and north over the river (Woodcutting 12).`, options: [bye] };
    }
    case 2:
      if (countItem(s, 'bronze_bracket')) return { speaker: name, text: 'Is that the bracket?', options: [{ label: 'Here’s the bronze bracket.', go: '!bracket' }, bye] };
      return { speaker: name, text: 'A bronze bracket, from two bronze bars on Bram’s anvil. Smithing 5 should do it.', options: [bye] };
    case 3:
      return {
        speaker: name,
        text: skillLevel(s, 'firemaking', cap) >= QUEST.lightLevel ? 'She’s ready. Light the beacon with your tinderbox.' : `She’s ready, but oak is stubborn. Come back with ${SKILL_NAMES.firemaking} ${QUEST.lightLevel}.`,
        options: [bye],
      };
    default:
      return { speaker: name, text: 'Look at that light. The fog’s off the cove, and something big is stirring in there. Watch the water around your feet.', options: [bye] };
  }
}

/** Pick a dialog option. Returns false if that option isn't on offer. */
export function choose(s: TwState, i: number, r: Rules): boolean {
  if (!s.dialog) return false;
  const view = dialogView(s, s.dialog.npc, s.dialog.node, r.cap);
  const opt = view?.options[i];
  if (!view || !opt) return false;
  if (!opt.go.startsWith('!')) {
    s.dialog.node = opt.go;
    return true;
  }
  s.dialog = null;
  switch (opt.go) {
    case '!bank':
      s.ui = 'bank';
      break;
    case '!store':
      s.ui = 'store';
      break;
    case '!accept':
      s.quest = 1;
      say(s, `Quest started: ${QUEST.name}.`, 'level');
      break;
    case '!logs':
      if (countItem(s, QUEST.logs) >= QUEST.logCount) {
        removeItem(s, QUEST.logs, QUEST.logCount);
        s.quest = 2;
        say(s, 'You hand over the oak logs. Next: a bronze bracket.', 'npc');
      }
      break;
    case '!bracket':
      if (removeItem(s, 'bronze_bracket', 1)) {
        s.quest = 3;
        say(s, 'Ilse fits the bracket to the brazier. Now light the beacon.', 'npc');
      }
      break;
    default:
      break;
  }
  return true;
}

