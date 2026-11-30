// Cooldown's interface styles, injected once. Two layouts share one set of
// elements: `.mouse` (keyboard and mouse: a dock at the bottom) and `.touch`
// (a stick on the left, attack and abilities in an arc on the right).
//
// The look: machined plates (art.ts) with their top-left and bottom-right
// corners cut, the game's own stroke lettering (glyph.ts) for anything you
// read at a glance, cold blue for you and heat orange for the bot. No rounded
// cards, no drop shadows, no stock controls.
import { ATTACK_PLATE, FARM_PLATE, FRAMES, HATCH, KEYCAPS, LEVEL_PLATE, RANK_PLATE, STICK_KNOB, STICK_RING } from './art.ts';

export const STYLE_ID = 'cooldown-view-style';

/** A plate as a border image: `w` is how thick its edges draw, in px. */
const plate = (src: string, w = 9) => `border:${w}px solid transparent; border-image:${src} 14 fill / ${w}px stretch; background:none; border-radius:0;`;

export const CSS = `
.cd { position:absolute; inset:0; overflow:hidden; background:#0b0f15; color:#e6e9ef;
  font:14px/1.4 "Bahnschrift", "DIN Alternate", "Barlow", "Roboto Condensed", "Segoe UI", system-ui, sans-serif;
  user-select:none; -webkit-user-select:none; -webkit-tap-highlight-color:transparent;
  --blue:#2f6fdb; --blue-l:#8db8ff; --orange:#e8892b; --orange-l:#ffc27a; --gold:#f2c14e; --mana:#8f7cf0;
  --dim:#8d99ab; --ink:#e6e9ef; --hurt:#ff8f7a; --heal:#5fd3b0; }
.cd *, .cd *::before, .cd *::after { box-sizing:border-box; }
.cd canvas.cd-world { position:absolute; inset:0; width:100%; height:100%; display:block; touch-action:none; }
.cd button { font:inherit; color:inherit; cursor:pointer; touch-action:manipulation; margin:0; }
.cd .cd-hud button, .cd .cd-pause, .cd .cd-mini { touch-action:none; }
.cd svg.gt { display:block; overflow:visible; flex:none; }
.cd .hide { display:none !important; }
.cd .cap { text-transform:uppercase; letter-spacing:0.12em; font-size:10.5px; color:var(--dim); }
.cd-hud { position:absolute; inset:0; pointer-events:none; }
.cd-hud > * { pointer-events:auto; }
.cd-hud .passive { pointer-events:none; }

.cd-btn { ${plate(FRAMES.btn)} min-width:44px; min-height:44px; display:inline-flex; align-items:center; justify-content:center; gap:6px; padding:0 6px; color:#dbe6f7; }
.cd-btn:hover { border-image-source:${FRAMES.btnHot}; }
.cd-btn:active { transform:translateY(1px); }
.cd-btn:disabled { opacity:0.4; cursor:default; transform:none; }
.cd-btn.primary { border-image-source:${FRAMES.primary}; color:#fff; }
.cd-btn.danger { border-image-source:${FRAMES.danger}; color:var(--hurt); }
.cd-btn.on { border-image-source:${FRAMES.selected}; }
.cd-btn:focus-visible, .cd-hero:focus-visible, .cd-tier:focus-visible, .cd-item:focus-visible { outline:2px solid #fff; outline-offset:2px; }
.cd-pause { position:absolute; left:8px; top:8px; width:44px; height:44px; padding:0; z-index:7; }
.cd-pause svg { width:16px; height:16px; }

/* Top: the scoreboard, a plate with your kills in blue and the bot's in orange. */
.cd-score { ${plate(FRAMES.panel, 8)} position:absolute; top:6px; left:50%; transform:translateX(-50%); display:flex; align-items:center; gap:10px; padding:0 6px; height:40px;
  white-space:nowrap; pointer-events:none; }
.cd-score .k { display:flex; align-items:center; gap:5px; }
.cd-score .k::before { content:""; width:4px; height:16px; background:currentColor; clip-path:polygon(0 25%, 100% 0, 100% 75%, 0 100%); }
.cd-score .k.b { color:var(--blue-l); }
.cd-score .k.o { color:var(--orange-l); flex-direction:row-reverse; }
.cd-score .k.o::before { clip-path:polygon(0 0, 100% 25%, 100% 100%, 0 75%); }
.cd-score .time { color:#f4f6fb; padding:0 2px; }
.cd-score .sub { color:var(--dim); font-size:11px; letter-spacing:0.1em; text-transform:uppercase; border-left:1px solid #22324a; padding-left:9px; }
.cd-mini { position:absolute; top:6px; right:8px; border:1px solid #22324a; background:rgba(9,12,18,0.85); clip-path:polygon(8px 0, 100% 0, 100% calc(100% - 8px), calc(100% - 8px) 100%, 0 100%, 0 8px); }

/* Your hero: level, health, mana, experience. */
.cd-vitals { ${plate(FRAMES.panel, 8)} display:flex; align-items:center; gap:8px; padding:0 4px; pointer-events:none; }
.cd-level { width:32px; height:32px; flex:none; display:grid; place-items:center; background:${LEVEL_PLATE} center/100% 100% no-repeat; color:#fff; }
.cd-bars { flex:1; display:grid; gap:3px; min-width:0; }
.cd-bar { position:relative; height:14px; background:#05070b; overflow:hidden; clip-path:polygon(4px 0, 100% 0, 100% calc(100% - 4px), calc(100% - 4px) 100%, 0 100%, 0 4px); }
.cd-bar i { position:absolute; left:0; top:0; bottom:0; width:0; background:linear-gradient(#6aa6ff, #2f6fdb 60%, #2459b8); }
.cd-bar.hp::after { content:""; position:absolute; inset:0; pointer-events:none;
  background:repeating-linear-gradient(90deg, transparent 0 calc(var(--tick, 10%) - 1px), rgba(5,7,11,0.7) calc(var(--tick, 10%) - 1px) var(--tick, 10%)); }
.cd-bar.mp i { background:linear-gradient(#b2a4ff, #7a66e8 60%, #5c4bc4); }
.cd-bar i.sh { background:linear-gradient(#ffffff, #cfd8e6); }
.cd-bar b { position:absolute; inset:0; z-index:1; font:600 10px/14px ui-monospace, Menlo, Consolas, monospace; text-align:center; color:#fff; text-shadow:0 0 2px #000, 0 0 2px #000; }
.cd-bar.xp { height:4px; clip-path:none; }
.cd-bar.xp i { background:var(--gold); }

/* Abilities: keycaps, a dark sweep while they cool down. */
.cd-ab { position:absolute; width:60px; height:60px; }
.cd-ability { position:absolute; inset:0; border:0; padding:0; background:${KEYCAPS.cooling} center/100% 100% no-repeat; display:grid; place-items:center; }
.cd-ab.ready .cd-ability { background-image:${KEYCAPS.ready}; }
.cd-ab.nomana .cd-ability { background-image:${KEYCAPS.nomana}; }
.cd-ab.locked .cd-ability { background-image:${KEYCAPS.locked}; }
.cd-ab.aiming .cd-ability { background-image:${KEYCAPS.aiming}; }
.cd-ability .ic svg { width:28px; height:28px; fill:none; stroke:#e3ecff; stroke-width:1.8; stroke-linecap:square; stroke-linejoin:miter; display:block; }
.cd-ab.locked .ic { opacity:0.3; }
.cd-ab.nomana .ic svg { stroke:#b3a8ff; }
.cd-ability .key { position:absolute; left:9px; top:8px; color:#b9d0f2; }
.cd-ability .cost { position:absolute; right:9px; bottom:8px; color:#c3b8ff; }
.cd-ability .sweep { position:absolute; inset:7px; background:conic-gradient(rgba(3,5,9,0.78) var(--cd, 0%), transparent 0);
  clip-path:polygon(9px 0, calc(100% - 9px) 0, 100% 9px, 100% calc(100% - 9px), calc(100% - 9px) 100%, 9px 100%, 0 calc(100% - 9px), 0 9px); pointer-events:none; }
.cd-ability .cdt { position:absolute; inset:0; display:grid; place-items:center; color:#fff; pointer-events:none; }
.cd-ability .cdt svg { filter:drop-shadow(0 0 2px #000); }
.cd-pips { position:absolute; left:0; right:0; bottom:-8px; display:flex; justify-content:center; gap:3px; pointer-events:none; }
.cd-pips i { width:8px; height:4px; background:#273246; transform:skewX(-30deg); }
.cd-pips i.on { background:var(--gold); }
.cd-rank { position:absolute; width:44px; height:44px; left:8px; top:-50px; border:0; background:none; padding:0; display:none; }
.cd-rank::before { content:""; position:absolute; left:8px; top:8px; width:28px; height:28px; background:${RANK_PLATE} center/100% 100% no-repeat; animation:cd-pulse 1.1s ease-in-out infinite; }
.cd-ab.canrank .cd-rank { display:block; }
@keyframes cd-pulse { 50% { transform:translateY(-3px); } }

/* Attack and farm (touch). */
.cd-atk, .cd-farm { position:absolute; border:0; padding:0; display:grid; place-items:center; background:center/100% 100% no-repeat; }
.cd-atk svg, .cd-farm svg { fill:none; stroke:#fff; stroke-width:2; stroke-linecap:square; stroke-linejoin:miter; }
.cd-atk { width:84px; height:84px; background-image:${ATTACK_PLATE}; }
.cd-atk svg { width:34px; height:34px; }
.cd-farm { width:50px; height:50px; background-image:${FARM_PLATE}; }
.cd-farm svg { width:20px; height:20px; stroke:var(--gold); }
.cd-atk:active, .cd-farm:active { filter:brightness(1.5); }

/* Shop, recall, tonic. */
.cd-util { position:absolute; display:flex; gap:4px; }
.cd-util .cd-btn { padding:0 4px; }
.cd-util svg { width:18px; height:18px; fill:none; stroke:currentColor; stroke-width:1.8; stroke-linecap:square; stroke-linejoin:miter; }
.cd-util .cd-btn.on { border-image-source:${FRAMES.selected}; }
.cd-items { ${plate(FRAMES.panel, 8)} position:absolute; display:grid; grid-template-columns:repeat(3, 32px); gap:3px; padding:2px; pointer-events:none; }
.cd-slot { width:32px; height:32px; background:#070a10; display:grid; place-items:center;
  clip-path:polygon(6px 0, 100% 0, 100% calc(100% - 6px), calc(100% - 6px) 100%, 0 100%, 0 6px); }
.cd-slot svg, .cd-icon svg { width:22px; height:22px; fill:none; stroke-width:1.8; stroke-linecap:square; stroke-linejoin:miter; }

/* Keyboard and mouse: a dock along the bottom. */
.cd.mouse .cd-dock { position:absolute; bottom:10px; left:50%; transform:translateX(-50%); display:flex; align-items:flex-end; gap:8px; pointer-events:none; }
.cd.mouse .cd-dock > * { pointer-events:auto; }
.cd.mouse .cd-center { display:flex; flex-direction:column; gap:14px; width:284px; }
.cd.mouse .cd-abrow { position:relative; height:60px; }
.cd.mouse .cd-ab { top:0; }
.cd.mouse .cd-ab[data-slot="0"] { left:0; } .cd.mouse .cd-ab[data-slot="1"] { left:74px; }
.cd.mouse .cd-ab[data-slot="2"] { left:148px; } .cd.mouse .cd-ab[data-slot="3"] { left:224px; }
.cd.mouse .cd-atk, .cd.mouse .cd-farm, .cd.mouse .cd-stick { display:none; }
.cd.mouse .cd-util { position:static; flex-direction:column; align-items:stretch; }
.cd.mouse .cd-items { position:static; }

/* Touch: stick on the left, an arc of buttons on the right. */
.cd.touch .cd-dock, .cd.touch .cd-center { display:contents; }
.cd.touch .cd-vitals { position:absolute; left:56px; top:6px; height:44px; width:min(196px, calc(50vw - 40px)); padding:0 2px; gap:5px; }
.cd.touch .cd-level { width:26px; height:26px; }
.cd.touch .cd-bar { height:10px; }
.cd.touch .cd-bar b { font-size:8.5px; line-height:10px; }
.cd.touch .cd-bar.xp { height:3px; }
.cd.touch .cd-util { left:6px; top:56px; flex-direction:column; }
/* On a phone the top row belongs to the vitals and the map; the score sits under them, beside the buttons. */
.cd.touch .cd-score { top:56px; left:82px; transform:none; height:36px; }
.cd.touch .cd-score .sub { display:none; }
.cd.touch .cd-items { display:none; }
.cd.touch .cd-abrow { position:absolute; right:0; bottom:0; width:0; height:0; }
.cd.touch .cd-ab { width:56px; height:56px; }
.cd.touch .cd-ability .key { display:none; }
.cd.touch .cd-ability .ic svg { width:26px; height:26px; }
.cd.touch .cd-atk { right:28px; bottom:28px; }
.cd.touch .cd-farm { right:114px; bottom:18px; }
/* Attack button centre: 70 px in from the right and the bottom. Abilities on an arc 120 px out. */
.cd.touch .cd-ab[data-slot="0"] { right:162px; bottom:42px; }
.cd.touch .cd-ab[data-slot="1"] { right:146px; bottom:102px; }
.cd.touch .cd-ab[data-slot="2"] { right:102px; bottom:146px; }
.cd.touch .cd-ab[data-slot="3"] { right:42px; bottom:162px; }
.cd.touch .cd-ab[data-slot="0"] .cd-rank { left:-46px; top:6px; }
.cd.touch .cd-ab[data-slot="1"] .cd-rank { left:-38px; top:-20px; }
.cd.touch .cd-ab[data-slot="2"] .cd-rank { left:-20px; top:-38px; }
.cd.touch .cd-ab[data-slot="3"] .cd-rank { left:6px; top:-46px; }
.cd-stick { position:absolute; width:120px; height:120px; margin:-60px 0 0 -60px; background:${STICK_RING} center/100% 100% no-repeat; pointer-events:none; }
.cd-stick i { position:absolute; left:50%; top:50%; width:52px; height:52px; margin:-26px 0 0 -26px; background:${STICK_KNOB} center/100% 100% no-repeat; }
.cd-stick.idle { opacity:0.45; }

/* Messages over the lane. */
.cd-banner { position:absolute; left:50%; top:20%; transform:translateX(-50%); display:flex; justify-content:center; padding:10px 22px; pointer-events:none; opacity:0; transition:opacity 0.25s;
  max-width:calc(100% - 20px); color:#f4f6fb;
  background:linear-gradient(90deg, transparent, rgba(9,13,20,0.92) 18%, rgba(9,13,20,0.92) 82%, transparent);
  border-top:1px solid rgba(141,184,255,0.5); border-bottom:1px solid rgba(141,184,255,0.5); }
.cd-banner svg.gt { max-width:100%; height:auto; }
.cd-banner.on { opacity:1; }
.cd-banner.good { color:var(--blue-l); }
.cd-banner.bad { color:var(--orange-l); border-color:rgba(255,194,122,0.5); }
.cd-toast { ${plate(FRAMES.toast, 8)} position:absolute; left:50%; bottom:190px; transform:translateX(-50%); padding:0 8px; min-height:34px; display:flex; align-items:center; color:#ffd8cf;
  font-size:13px; pointer-events:none; opacity:0; transition:opacity 0.2s; white-space:nowrap; }
.cd.touch .cd-toast { bottom:auto; top:112px; }
.cd-toast.on { opacity:1; }
.cd-dead { ${plate(FRAMES.panel)} position:absolute; left:50%; top:32%; transform:translateX(-50%); text-align:center; pointer-events:none; padding:4px 12px; display:grid; justify-items:center; gap:4px; color:#f4f6fb; }
.cd-dead span { color:var(--dim); font-size:12.5px; }
.cd-tip { ${plate(FRAMES.panel)} position:absolute; max-width:270px; padding:2px 4px; font-size:12.5px; pointer-events:none; z-index:8; color:#c9d1dc; }
.cd-tip b { display:block; font-size:13px; margin-bottom:2px; color:#fff; letter-spacing:0.02em; }
.cd-tip .meta { color:var(--gold); margin-top:4px; font-size:11.5px; }

/* The shop. */
.cd-shop { ${plate(FRAMES.panel, 12)} position:absolute; z-index:3; right:10px; top:56px; bottom:96px; width:min(450px, calc(100% - 20px)); display:flex; flex-direction:column; touch-action:pan-y; }
.cd.touch .cd-shop { left:6px; right:6px; top:auto; bottom:6px; width:auto; max-height:80%; }
.cd-shop header { display:flex; align-items:center; gap:10px; padding:0 0 6px 4px; border-bottom:1px solid #1d2a3c; }
.cd-shop header .ttl { flex:1; color:#f4f6fb; }
.cd-shop header .gold { color:var(--gold); display:flex; align-items:center; gap:5px; }
.cd-shop .where { padding:6px 4px; font-size:12px; color:var(--dim); }
.cd-shop .where.ok { color:var(--heal); }
.cd-shop .list { overflow-y:auto; padding:2px 0 8px; display:grid; grid-template-columns:repeat(auto-fill, minmax(196px, 1fr)); gap:6px; }
.cd-item { ${plate(FRAMES.btn, 8)} display:flex; gap:8px; align-items:center; padding:0 2px; text-align:left; min-height:52px; }
.cd-item:hover { border-image-source:${FRAMES.btnHot}; }
.cd-item.next { border-image-source:${FRAMES.gold}; }
.cd-item.cant { cursor:default; }
.cd-item.cant .nm, .cd-item.cant .cd-icon { opacity:0.55; }
.cd-item .txt { flex:1; min-width:0; }
.cd-item .nm { font-weight:600; display:block; color:#f1f4f9; letter-spacing:0.02em; }
.cd-item .st { color:var(--dim); font-size:11.5px; display:block; line-height:1.3; }
.cd-item .pr { color:var(--gold); }
.cd-item.cant .pr { color:#7c7259; }
.cd-item.owned { opacity:0.5; }
.cd-item .tag { font-size:9.5px; color:var(--gold); text-transform:uppercase; letter-spacing:0.14em; display:block; }
.cd-icon { width:36px; height:36px; flex:none; background:#070a10; display:grid; place-items:center; clip-path:polygon(7px 0, 100% 0, 100% calc(100% - 7px), calc(100% - 7px) 100%, 0 100%, 0 7px); }
.cd-inv { display:flex; gap:5px; padding:8px 0 0; border-top:1px solid #1d2a3c; flex-wrap:wrap; align-items:center; }
.cd-inv .cap { margin-right:4px; }
.cd-inv button { width:50px; height:50px; border:0; background:#070a10; padding:2px; display:grid; place-items:center; font-size:9.5px; color:var(--gold); letter-spacing:0.05em;
  clip-path:polygon(8px 0, 100% 0, 100% calc(100% - 8px), calc(100% - 8px) 100%, 0 100%, 0 8px); }
.cd-inv button:not(:disabled):hover { background:#141d2c; }
.cd-inv button:disabled { color:var(--dim); cursor:default; }
.cd-inv button svg { width:22px; height:22px; fill:none; stroke-width:1.8; stroke-linecap:square; stroke-linejoin:miter; }

/* Full screens: hero select, the end of a match, the pause menu. */
.cd-screen { position:absolute; inset:0; z-index:4; overflow-y:auto; touch-action:pan-y; display:flex; justify-content:center; padding:62px 14px 24px;
  background:${HATCH}, radial-gradient(ellipse at 50% 35%, rgba(11,15,21,0.35), rgba(5,7,11,0.88) 75%); }
.cd-screen .inner { width:100%; max-width:880px; margin:auto 0; }
.cd-select .head { display:flex; flex-direction:column; align-items:flex-start; gap:6px; margin-bottom:16px; }
.cd-select .cd-logo { max-width:100%; height:auto; }
.cd-select .lede { margin:0; color:#aeb8c6; max-width:52ch; }
.cd-heroes { display:grid; grid-template-columns:repeat(auto-fit, minmax(250px, 1fr)); gap:10px; }
.cd-hero { ${plate(FRAMES.btn, 10)} text-align:left; padding:2px; display:flex; gap:12px; align-items:flex-start; min-height:44px; }
.cd-hero:hover { border-image-source:${FRAMES.btnHot}; }
.cd-hero.on { border-image-source:${FRAMES.selected}; }
.cd-hero svg.em { flex:none; }
.cd-hero .nm { display:block; color:#f4f6fb; margin:3px 0 5px; }
.cd-hero .role { color:var(--blue-l); font-size:10.5px; text-transform:uppercase; letter-spacing:0.16em; display:block; }
.cd-hero .bl { color:#c3cbd6; font-size:13px; display:block; }
.cd-hero .rec { color:var(--dim); font-size:11.5px; display:block; margin-top:6px; letter-spacing:0.02em; }
.cd-kit { margin-top:10px; display:grid; grid-template-columns:repeat(auto-fit, minmax(160px, 1fr)); gap:6px; }
.cd-kit > div { ${plate(FRAMES.card, 8)} padding:2px 4px; font-size:12px; color:#aeb8c6; line-height:1.35; }
.cd-kit .hd { display:flex; align-items:center; gap:7px; color:#f1f4f9; font-size:12.5px; font-weight:600; margin-bottom:3px; letter-spacing:0.02em; }
.cd-kit .hd .kk { color:var(--gold); width:16px; display:grid; place-items:center; }
.cd-tiers { margin-top:14px; display:grid; grid-template-columns:repeat(auto-fit, minmax(200px, 1fr)); gap:6px; }
.cd-tier { ${plate(FRAMES.btn, 9)} text-align:left; padding:2px 4px; min-height:44px; display:grid; gap:3px; align-content:start; }
.cd-tier:hover:not(:disabled) { border-image-source:${FRAMES.btnHot}; }
.cd-tier.on { border-image-source:${FRAMES.heat}; }
.cd-tier:disabled { opacity:0.42; cursor:default; }
.cd-tier .nm { color:#f4f6fb; }
.cd-tier.on .nm { color:var(--orange-l); }
.cd-tier .ds { color:#aeb8c6; font-size:12px; display:block; line-height:1.3; }
.cd-tier .st { font-size:10.5px; display:block; color:var(--gold); text-transform:uppercase; letter-spacing:0.1em; }
.cd-go { margin-top:14px; width:100%; min-height:56px; }
.cd-help { color:var(--dim); font-size:12px; margin:12px 0 0; }
.cd-end .inner, .cd-menu .inner { ${plate(FRAMES.panel, 14)} max-width:440px; padding:10px 10px 8px; text-align:center; }
.cd-end h2 { margin:0 0 4px; display:flex; justify-content:center; }
.cd-end h2.won { color:var(--blue-l); }
.cd-end h2.lost { color:var(--orange-l); }
.cd-end h2 svg { max-width:100%; height:auto; }
.cd-end .sub { color:#aeb8c6; margin:0 0 14px; font-size:13px; }
.cd-stats { display:grid; grid-template-columns:repeat(2, 1fr); gap:6px; margin:0 0 12px; }
.cd-stats > div { ${plate(FRAMES.card, 8)} padding:4px 2px; display:grid; justify-items:center; gap:4px; color:#f4f6fb; }
.cd-stats span { color:var(--dim); font-size:11px; letter-spacing:0.04em; }
.cd-end .paid { color:var(--gold); margin:0 0 6px; display:flex; justify-content:center; }
.cd-end .promo { color:var(--heal); margin:0 0 10px; font-size:13px; letter-spacing:0.02em; }
.cd-row { display:flex; gap:6px; justify-content:center; flex-wrap:wrap; margin-top:10px; }
.cd-row .cd-btn { flex:1; min-width:128px; min-height:50px; }
.cd-row .cd-btn[data-play].primary { flex:1 1 100%; }
.cd-menu { background:${HATCH}, rgba(5,7,11,0.72); }
.cd-menu h2 { margin:2px 0 12px; display:flex; justify-content:center; color:#f4f6fb; }
.cd-menu .col { display:grid; gap:6px; }
.cd-menu .col .cd-btn { min-height:50px; }
.cd-seg { display:flex; gap:4px; justify-content:center; margin-top:4px; flex-wrap:wrap; }
.cd-seg .cd-btn { flex:1; font-size:12.5px; padding:0 4px; }
.cd-menu .lbl { margin:14px 0 2px; text-align:left; }
.cd-menu .help { color:var(--dim); font-size:12px; text-align:left; margin:12px 0 0; line-height:1.45; }
.cd-paused { position:absolute; inset:0; z-index:6; display:grid; place-items:center; background:${HATCH}, rgba(5,7,11,0.55); pointer-events:none; }
.cd-paused p { ${plate(FRAMES.panel, 12)} padding:4px 10px; margin:0; display:grid; justify-items:center; gap:7px; color:#dbe6f7; }
@media (max-width: 420px) {
  .cd-score { gap:7px; }
  .cd-score .sub { display:none; }
  .cd-hero svg.em { width:56px; height:56px; }
}
`;
