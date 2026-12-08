// The paper pages' stylesheet, injected once. Every class starts `bp-`.
import { HAND, PRINT, fontFaceCss } from './fonts.ts';
import { coverTexture, paperTexture } from './textures.ts';

export const INK = '#2f2b26';
export const GRAPHITE = '#4a453e';
export const FAINT = '#8f877a';
export const RED = '#a8462f';
export const SAGE = '#6f8a5d';
export const WASH = {
  ochre: 'rgba(212, 164, 84, 0.42)',
  sage: 'rgba(132, 166, 116, 0.38)',
  blue: 'rgba(110, 146, 186, 0.34)',
  rose: 'rgba(204, 120, 104, 0.32)',
  grey: 'rgba(140, 136, 128, 0.25)',
} as const;

let injected = false;

export function injectStyle(): void {
  if (injected || typeof document === 'undefined') return;
  injected = true;
  const paper = paperTexture();
  const cover = coverTexture();
  const css = `
${fontFaceCss()}
.bp-root{position:absolute;inset:0;pointer-events:none;font-family:"${HAND}",cursive;color:${INK};-webkit-font-smoothing:antialiased;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent;z-index:20;overflow:hidden}
.bp-root *{box-sizing:border-box}
.bp-root [tabindex]{outline:none}
.bp-hud{position:absolute;inset:0;pointer-events:none;--s:.8}

/* ---------------------------------------------------------------- hints */
.bp-hints{position:absolute;left:max(14px,env(safe-area-inset-left));top:max(16px,env(safe-area-inset-top));display:flex;flex-direction:column;align-items:flex-start;gap:10px;width:min(62vw,380px)}
.bp-hint{position:relative;padding:7px 16px 8px 18px;font-size:21px;font-weight:500;line-height:1.18;color:${GRAPHITE};text-align:left;transition:opacity .6s ease,transform .6s ease;opacity:0;transform:translateY(-6px) rotate(var(--rot,0deg))}
.bp-hint.is-in{opacity:1;transform:translateY(0) rotate(var(--rot,0deg))}
.bp-hint::before{content:"";position:absolute;inset:0;background:url(${paper}) repeat;background-size:320px;opacity:.92;clip-path:var(--clip);box-shadow:0 1px 2px rgba(0,0,0,.2);z-index:-1;filter:drop-shadow(0 2px 3px rgba(40,30,15,.25))}
.bp-hint .bp-tape{position:absolute;top:-6px;left:-10px;width:40px;height:13px;background:rgba(235,226,196,.78);transform:rotate(-34deg);box-shadow:0 0 1px rgba(0,0,0,.15)}
/* a narrow upright screen with the phone up: the phone fills it, so one smaller note sits under it */
@media (orientation: portrait) and (max-width: 720px){
[data-phone="up"] .bp-hints{top:auto;bottom:max(10px,env(safe-area-inset-bottom));width:min(94vw,440px)}
[data-phone="up"] .bp-hint{font-size:17px;padding:5px 12px 6px 14px}
[data-phone="up"] .bp-hint.is-in ~ .bp-hint{display:none}
}
.bp-key{display:inline-block;position:relative;min-width:1.25em;padding:0 .3em;margin:0 .12em;font-weight:700;font-size:.86em;line-height:1.15;text-align:center;vertical-align:.06em}
.bp-key svg{position:absolute;inset:-2px -3px;width:calc(100% + 6px);height:calc(100% + 4px);overflow:visible;pointer-events:none}

/* ---------------------------------------------------------------- the journal tab and yard notes */
.bp-tab{position:absolute;right:max(14px,env(safe-area-inset-right));top:max(10px,env(safe-area-inset-top));width:78px;pointer-events:auto;cursor:pointer;text-align:center;transition:transform .25s ease, opacity .4s ease}
.bp-tab:hover,.bp-tab:focus-visible{transform:translateY(2px) rotate(-1.5deg)}
.bp-tab svg{display:block;width:78px;height:70px;overflow:visible}
.bp-tab .bp-tab-label{position:relative;display:inline-block;margin-top:-2px;padding:0 9px 2px;font-size:20px;font-weight:600;color:${GRAPHITE};transform:rotate(-3deg)}
.bp-tab .bp-tab-label::before{content:"";position:absolute;inset:0;background:url(${paper}) repeat;background-size:320px;opacity:.94;clip-path:polygon(2% 8%,97% 0,100% 88%,4% 100%);z-index:-1;filter:drop-shadow(0 1px 2px rgba(40,30,15,.3))}
.bp-tab.is-hidden{opacity:0;pointer-events:none}
.bp-yardnote{position:absolute;right:max(14px,env(safe-area-inset-right));top:calc(max(10px,env(safe-area-inset-top)) + 104px);width:min(250px,60vw);pointer-events:auto;padding:10px 14px 12px;font-size:21px;line-height:1.15;transform:rotate(1.2deg);transition:opacity .5s ease, transform .5s ease}
.bp-yardnote::before{content:"";position:absolute;inset:0;background:url(${paper}) repeat;background-size:320px;clip-path:var(--clip);z-index:-1;filter:drop-shadow(0 2px 3px rgba(40,30,15,.28))}
.bp-yardnote.is-out{opacity:0;transform:rotate(1.2deg) translateY(-8px);pointer-events:none}
.bp-yardnote .bp-choice{font-size:21px}

/* ---------------------------------------------------------------- the book */
.bp-stage{position:absolute;inset:0;pointer-events:none;visibility:hidden}
.bp-stage.is-open{pointer-events:auto;visibility:visible}
.bp-scrim{position:absolute;inset:0;background:radial-gradient(ellipse at 50% 55%,rgba(42,36,28,.42),rgba(26,22,16,.7));opacity:0;transition:opacity .5s ease}
.bp-stage.is-open .bp-scrim{opacity:1}
.bp-book{position:absolute;left:50%;top:50%;perspective:2400px;transform-style:preserve-3d}
.bp-cover{position:absolute;inset:calc(var(--cv) * -1);border-radius:6px;background:url(${cover}) repeat #3d4a3f;background-size:128px;box-shadow:0 30px 60px rgba(10,8,4,.55),0 8px 18px rgba(10,8,4,.4),inset 0 0 0 1px rgba(255,255,255,.06),inset 0 0 18px rgba(0,0,0,.35)}
.bp-edges{position:absolute;inset:0;pointer-events:none}
.bp-edges::before,.bp-edges::after{content:"";position:absolute;left:3px;right:3px;bottom:-3px;height:3px;background:repeating-linear-gradient(180deg,#e9e1cf 0 1px,#cfc5b0 1px 2px);border-radius:0 0 3px 3px}
.bp-edges::after{bottom:-5px;left:6px;right:6px;opacity:.8}
.bp-spread{position:absolute;inset:0;display:flex;transform-style:preserve-3d}
.bp-page{position:relative;flex:1 1 0;height:100%;overflow:hidden;background:url(${paper}) repeat #f4eee1;background-size:320px}
.bp-page::after{content:"";position:absolute;inset:0;pointer-events:none;background:radial-gradient(ellipse at 50% 45%,rgba(255,252,240,0) 55%,rgba(150,125,90,.14) 100%)}
.bp-wide .bp-page.bp-left{border-radius:3px 0 0 3px}
.bp-wide .bp-page.bp-left::after{background:radial-gradient(ellipse at 50% 45%,rgba(255,252,240,0) 55%,rgba(150,125,90,.12) 100%),linear-gradient(90deg,rgba(0,0,0,0) 80%,rgba(80,62,38,.10) 93%,rgba(60,45,25,.32) 100%)}
.bp-wide .bp-page.bp-right{border-radius:0 3px 3px 0}
.bp-wide .bp-page.bp-right::after{background:radial-gradient(ellipse at 50% 45%,rgba(255,252,240,0) 55%,rgba(150,125,90,.12) 100%),linear-gradient(270deg,rgba(0,0,0,0) 82%,rgba(80,62,38,.09) 93%,rgba(60,45,25,.30) 100%)}
.bp-narrow .bp-page{border-radius:3px}
.bp-narrow .bp-page::after{background:radial-gradient(ellipse at 50% 45%,rgba(255,252,240,0) 55%,rgba(150,125,90,.12) 100%),linear-gradient(90deg,rgba(60,45,25,.22) 0,rgba(80,62,38,.06) 4%,rgba(0,0,0,0) 9%)}
.bp-gutter{position:absolute;left:50%;top:0;bottom:0;width:10px;margin-left:-5px;background:linear-gradient(90deg,rgba(60,45,25,0),rgba(60,45,25,.16) 40%,rgba(40,30,18,.34) 50%,rgba(60,45,25,.16) 60%,rgba(60,45,25,0));pointer-events:none;z-index:6}
.bp-inner{position:absolute;inset:var(--pad-t) var(--pad-x) var(--pad-b);display:flex;flex-direction:column}
.bp-sheet{position:absolute;top:0;height:100%;transform-style:preserve-3d;pointer-events:none;z-index:5;will-change:transform}
.bp-face{position:absolute;inset:0;backface-visibility:hidden;-webkit-backface-visibility:hidden;overflow:hidden}
.bp-face>.bp-page{width:100%;height:100%}
.bp-face.bp-back{transform:rotateY(180deg)}
.bp-shade{position:absolute;inset:0;pointer-events:none;opacity:0}

/* ---------------------------------------------------------------- type */
.bp-page{font-size:calc(var(--s) * 27px);line-height:1.22}
.bp-h1{position:relative;display:inline-block;font-weight:700;font-size:calc(var(--s) * 56px);line-height:1;margin:0 0 calc(var(--s) * 14px);align-self:flex-start;padding:0 .08em}
.bp-h2{position:relative;display:inline-block;font-weight:700;font-size:calc(var(--s) * 34px);line-height:1.05;margin:calc(var(--s) * 8px) 0 calc(var(--s) * 8px);align-self:flex-start}
.bp-sub{font-weight:500;font-size:calc(var(--s) * 24px);color:${GRAPHITE};margin:calc(var(--s) * -6px) 0 calc(var(--s) * 10px)}
.bp-line{font-weight:500;margin:0 0 calc(var(--s) * 7px);transform:rotate(var(--rot,0deg));transform-origin:0 50%}
.bp-small{font-weight:500;font-size:calc(var(--s) * 22px);color:${GRAPHITE}}
.bp-meds{font-weight:500;font-size:calc(var(--s) * 22px);color:${GRAPHITE};margin:calc(var(--s) * 6px) 0 calc(var(--s) * 14px);display:flex;align-items:baseline;gap:.35em}
.bp-meds svg{flex:0 0 auto;width:.8em;height:.45em;overflow:visible;transform:translateY(-.1em)}
.bp-print{font-family:"${PRINT}",serif;font-weight:600;font-size:calc(var(--s) * 12.5px);letter-spacing:.14em;text-transform:uppercase;color:#6a6255}
.bp-narrow [data-primary]{text-align:right}
.bp-spacer{flex:1 1 0;min-height:calc(var(--s) * 10px)}
.bp-row{display:flex;align-items:center;gap:calc(var(--s) * 14px)}
.bp-wash{position:absolute;pointer-events:none;z-index:-1}
.bp-wash svg{width:100%;height:100%;overflow:visible;display:block}
svg.bp-mark{position:absolute;left:0;top:0;pointer-events:none;overflow:visible}
.bp-section{position:relative;flex:0 0 auto;z-index:0}

/* ---------------------------------------------------------------- hand-lettered choices */
.bp-choice{position:relative;display:inline-block;cursor:pointer;font-weight:700;font-size:calc(var(--s) * 30px);line-height:1.1;padding:.08em .15em;color:${INK};transition:color .2s ease,transform .2s ease}
.bp-choice>svg.bp-mark{position:absolute;left:0;top:0;pointer-events:none;overflow:visible}
.bp-choice .bp-ul{stroke-dasharray:1;stroke-dashoffset:0;transition:opacity .3s ease}
.bp-choice .bp-loop{stroke-dasharray:1;stroke-dashoffset:1;opacity:0;transition:stroke-dashoffset .45s cubic-bezier(.5,.1,.3,1),opacity .12s linear}
.bp-choice:hover .bp-loop,.bp-choice:focus-visible .bp-loop,.bp-choice.is-on .bp-loop{stroke-dashoffset:0;opacity:1}
.bp-choice:hover .bp-ul,.bp-choice:focus-visible .bp-ul,.bp-choice.is-on .bp-ul{opacity:0}
.bp-choice:active{transform:translateY(1px)}
.bp-choice.is-primary{font-size:calc(var(--s) * 38px)}
.bp-choice.is-quiet{font-weight:600;font-size:calc(var(--s) * 25px);color:${GRAPHITE}}
.bp-choice.is-disabled{opacity:.38;cursor:default}
.bp-choice.is-disabled .bp-loop{stroke-dashoffset:1!important;opacity:0!important}
.bp-choices{display:flex;flex-wrap:wrap;align-items:baseline;gap:calc(var(--s) * 10px) calc(var(--s) * 30px)}
.bp-arrow{display:inline-block;width:1.4em;height:.7em;vertical-align:middle;margin-left:.25em;overflow:visible}

/* ---------------------------------------------------------------- scraps, cards, portraits */
.bp-scrap{position:relative;align-self:flex-start;max-width:100%;padding:calc(var(--s) * 14px) calc(var(--s) * 18px) calc(var(--s) * 15px);margin:calc(var(--s) * 10px) 0 calc(var(--s) * 14px);font-size:calc(var(--s) * 24px);font-weight:500;transform:rotate(var(--rot,0deg))}
.bp-scrap::before{content:"";position:absolute;inset:0;background:#fbf7ec;clip-path:var(--clip);z-index:-1;filter:drop-shadow(0 1px 1.5px rgba(60,45,25,.32)) drop-shadow(0 4px 8px rgba(60,45,25,.12))}
.bp-scrap.is-lined::before{background:repeating-linear-gradient(180deg,rgba(0,0,0,0) 0 calc(var(--s) * 27px),rgba(110,140,180,.28) calc(var(--s) * 27px) calc(var(--s) * 28px)),#fbf7ec}
.bp-tape{position:absolute;width:calc(var(--s) * 64px);height:calc(var(--s) * 20px);background:linear-gradient(180deg,rgba(240,232,205,.78),rgba(226,214,180,.72));box-shadow:0 0 1px rgba(80,60,30,.25);clip-path:polygon(0 8%,4% 0,9% 10%,14% 2%,86% 4%,91% 0,96% 8%,100% 2%,100% 92%,95% 100%,90% 90%,85% 98%,14% 96%,9% 100%,4% 92%,0 98%)}
.bp-list{display:flex;flex-direction:column;gap:calc(var(--s) * 4px);margin:0 0 calc(var(--s) * 8px)}
.bp-li{display:flex;align-items:baseline;gap:.45em;font-weight:500}
.bp-li svg{flex:0 0 auto;width:.7em;height:.4em;overflow:visible;transform:translateY(-.12em)}
.bp-fed{display:flex;align-items:center;gap:calc(var(--s) * 12px);margin:0 0 calc(var(--s) * 6px)}
.bp-fed canvas{flex:0 0 auto;width:calc(var(--s) * 58px);height:calc(var(--s) * 44px)}
.bp-fed .bp-first{color:${RED};font-weight:600;font-size:.86em;white-space:nowrap}
.bp-snaps{display:flex;justify-content:space-around;align-items:flex-start;margin:calc(var(--s) * 10px) 0 calc(var(--s) * 8px)}
.bp-snap{position:relative;width:calc(var(--s) * 176px);background:#fdfbf4;padding:calc(var(--s) * 7px) calc(var(--s) * 7px) calc(var(--s) * 8px);box-shadow:0 1px 2px rgba(50,38,20,.35),0 6px 14px rgba(50,38,20,.16);transform:rotate(var(--rot,0deg))}
.bp-snap canvas{display:block;width:100%;height:calc(var(--s) * 120px);background:#ece5d6}
.bp-snap-cap{font-weight:600;font-size:calc(var(--s) * 19px);line-height:1.08;color:${INK};text-align:center;margin-top:calc(var(--s) * 7px)}
.bp-snap .bp-first{display:block;font-weight:700;text-align:center;font-size:calc(var(--s) * 18px);margin-top:calc(var(--s) * 2px)}
.bp-portrait{position:relative;flex:0 0 auto;background:#fdfbf4;padding:calc(var(--s) * 9px) calc(var(--s) * 9px) calc(var(--s) * 26px);box-shadow:0 1px 2px rgba(50,38,20,.35),0 6px 14px rgba(50,38,20,.18);transform:rotate(var(--rot,0deg))}
.bp-portrait.is-empty{background:transparent;box-shadow:none}
.bp-frame{position:absolute;inset:calc(var(--s) * 4px)}
.bp-blank{position:relative;width:calc(var(--s) * 170px);height:calc(var(--s) * 34px);margin-bottom:calc(var(--s) * 6px)}
.bp-portrait canvas{display:block;width:100%;height:100%;background:#ece5d6}
.bp-portrait .bp-cap{position:absolute;left:0;right:0;bottom:calc(var(--s) * 2px);text-align:center;font-size:calc(var(--s) * 19px);font-weight:600;color:${GRAPHITE}}
.bp-card{position:relative;margin:calc(var(--s) * 10px) 0 calc(var(--s) * 8px);padding:calc(var(--s) * 10px) calc(var(--s) * 16px) calc(var(--s) * 12px);background:#f8f2e2;border:1px solid rgba(120,100,70,.35);border-radius:2px;box-shadow:0 1px 2px rgba(60,45,25,.2);transform:rotate(var(--rot,0deg))}
.bp-card-title{display:flex;justify-content:space-between;border-bottom:1.5px solid rgba(168,70,47,.55);padding-bottom:calc(var(--s) * 4px);margin-bottom:calc(var(--s) * 4px)}
.bp-field{display:flex;align-items:baseline;gap:calc(var(--s) * 10px);border-bottom:1px solid rgba(110,140,180,.45);min-height:calc(var(--s) * 34px);padding-top:calc(var(--s) * 4px)}
.bp-field .bp-meds svg{flex:0 0 auto;width:.8em;height:.45em;overflow:visible;transform:translateY(-.1em)}
.bp-print{flex:0 0 calc(var(--s) * 104px)}
.bp-field .bp-val{font-weight:600;font-size:calc(var(--s) * 25px);line-height:1.1}
.bp-field .bp-unknown{font-weight:400;font-size:calc(var(--s) * 22px);color:${FAINT}}
.bp-index{display:flex;flex-direction:column}
.bp-irow{position:relative;display:flex;align-items:center;gap:calc(var(--s) * 12px);padding:calc(var(--s) * 5px) calc(var(--s) * 4px);cursor:pointer;border-radius:2px}
.bp-irow canvas{flex:0 0 auto;width:calc(var(--s) * 52px);height:calc(var(--s) * 40px)}
.bp-irow .bp-iname{font-weight:700;font-size:calc(var(--s) * 27px);line-height:1}
.bp-irow .bp-iname>span{position:relative;display:inline-block}
.bp-irow .bp-iwhen{margin-top:calc(var(--s) * 3px);font-weight:500;font-size:calc(var(--s) * 20px);color:${GRAPHITE};line-height:1.1}
.bp-irow.is-fading{opacity:.55}
.bp-irow .bp-loop{stroke-dasharray:1;stroke-dashoffset:1;opacity:0;transition:stroke-dashoffset .4s ease,opacity .12s linear}
.bp-irow:hover .bp-loop,.bp-irow:focus-visible .bp-loop,.bp-irow.is-on .bp-loop{stroke-dashoffset:0;opacity:1}
.bp-note{font-weight:500;color:${GRAPHITE};font-size:calc(var(--s) * 23px)}
.bp-name-line{position:relative;display:flex;align-items:flex-end;min-height:calc(var(--s) * 62px);margin:calc(var(--s) * 6px) 0 calc(var(--s) * 14px);cursor:text}
.bp-name-text{font-weight:700;font-size:calc(var(--s) * 52px);line-height:1;white-space:pre;padding:0 .05em}
.bp-name-text.is-empty{color:${FAINT};font-weight:500;font-size:calc(var(--s) * 30px)}
.bp-caret{display:inline-block;width:calc(var(--s) * 3px);height:calc(var(--s) * 44px);margin-left:2px;background:${GRAPHITE};border-radius:2px;transform:rotate(8deg);animation:bp-blink 1.05s steps(1) infinite}
.bp-name-line:not(.is-focus) .bp-caret{visibility:hidden}
@keyframes bp-blink{50%{opacity:0}}
.bp-name-input{position:absolute;inset:0;width:100%;height:100%;opacity:0;border:0;padding:0;margin:0;background:transparent;color:transparent;caret-color:transparent;font-size:16px;cursor:text}
.bp-pagenum{position:absolute;bottom:calc(var(--s) * 14px);font-weight:500;font-size:calc(var(--s) * 19px);color:${FAINT}}
.bp-turn{position:absolute;bottom:calc(var(--s) * 10px);padding:calc(var(--s) * 6px) calc(var(--s) * 10px);font-weight:600;font-size:calc(var(--s) * 23px);color:${GRAPHITE};cursor:pointer;display:flex;align-items:center;gap:.3em;z-index:3}
.bp-turn svg{width:calc(var(--s) * 40px);height:calc(var(--s) * 18px);overflow:visible;flex:0 0 auto}
.bp-turn:hover,.bp-turn:focus-visible{color:${INK}}
.bp-close{position:absolute;top:calc(var(--s) * 12px);right:calc(var(--s) * 16px);font-weight:600;font-size:calc(var(--s) * 24px);color:${GRAPHITE};cursor:pointer;padding:.1em .3em;z-index:3}
.bp-close:hover,.bp-close:focus-visible{color:${INK}}
.bp-ribbon{position:absolute;top:-4px;width:calc(var(--s) * 16px);height:calc(var(--s) * 92px);background:linear-gradient(90deg,#8e3427,#a8442f 45%,#8a3022);clip-path:polygon(0 0,100% 0,100% 100%,50% 86%,0 100%);box-shadow:0 1px 2px rgba(0,0,0,.3);z-index:4}
.bp-sketch{position:relative;width:calc(var(--s) * 250px);margin:calc(var(--s) * 18px) 0 0 calc(var(--s) * 40px);transform:rotate(var(--rot,0deg))}
.bp-sketch.is-feeder{width:calc(var(--s) * 130px);margin-left:calc(var(--s) * 90px)}
.bp-sketch.is-feeder svg{display:block;width:100%;height:calc(var(--s) * 250px);overflow:visible}
.bp-sketch.is-feeder .bp-sketch-cap{text-align:left;white-space:nowrap;margin:calc(var(--s) * 2px) 0 0 calc(var(--s) * 60px)}
.bp-sketch.is-feeder.is-big{width:calc(var(--s) * 170px);margin:0 auto}
.bp-sketch.is-feeder.is-big svg{height:calc(var(--s) * 326px)}
.bp-sketch.is-feeder.is-big .bp-sketch-cap{margin-left:calc(var(--s) * 80px)}
.bp-sketch canvas{display:block;width:100%;height:calc(var(--s) * 190px)}
.bp-sketch-cap{font-weight:500;font-size:calc(var(--s) * 20px);color:${GRAPHITE};text-align:right;margin:calc(var(--s) * -6px) calc(var(--s) * 10px) 0 0}
.bp-doodle{position:absolute;pointer-events:none}
.bp-room{flex:1 1 0;min-height:0;position:relative;container-type:size}
.bp-room .bp-doodle{left:50%;top:10%;height:min(78%,calc(var(--s) * 210px));aspect-ratio:60/200}
@container (max-height:110px){.bp-room .bp-doodle{display:none}}
.bp-doodle svg{width:100%;height:100%;overflow:visible}

/* ---------------------------------------------------------------- step 6: the section tabs on the book's top edge */
.bp-tabs{position:absolute;right:calc(var(--s) * 56px);top:calc(var(--cv) * -1 - var(--s) * 31px);display:flex;align-items:flex-end;gap:calc(var(--s) * 5px);pointer-events:auto}
.bp-narrow .bp-tabs{right:calc(var(--s) * 30px)}
.bp-btab{position:relative;height:calc(var(--s) * 40px + var(--cv));padding:calc(var(--s) * 3px) calc(var(--s) * 17px) 0;cursor:pointer;font-weight:700;font-size:calc(var(--s) * 23px);line-height:1.2;color:${GRAPHITE};background:url(${paper}) repeat #e2d7bd;background-size:320px;clip-path:polygon(7% 0,93% 0,100% 100%,0 100%);transform:translateY(calc(var(--s) * 7px));transition:transform .2s ease,color .2s ease}
.bp-btab::after{content:"";position:absolute;inset:0;pointer-events:none;background:linear-gradient(180deg,rgba(255,255,255,0) 40%,rgba(60,45,25,.14))}
.bp-btab:hover,.bp-btab:focus-visible{transform:translateY(calc(var(--s) * 2px));color:${INK}}
.bp-btab.is-on{background-color:#f4eee1;transform:none;color:${INK};cursor:default}
.bp-btab.is-on::after{background:none}
.bp-btab-label{position:relative;display:inline-block;padding:0 .1em}

/* ---------------------------------------------------------------- step 6: the morning: news, where today */
.bp-opened{display:flex;align-items:baseline;gap:.25em;font-weight:700;font-size:calc(var(--s) * 29px);line-height:1.1}
.bp-opened svg{flex:0 0 auto;transform:translateY(.05em)}
.bp-scrap-gap{margin-top:calc(var(--s) * 6px)}
.bp-sanct-link{text-align:right;margin:0 0 calc(var(--s) * 4px)}
.bp-sanct-link .bp-choice{font-size:calc(var(--s) * 23px)}
.bp-where-sec .bp-h2{margin:0 0 calc(var(--s) * 4px + 10px)}
.bp-narrow .bp-where-sec{text-align:left}
.bp-wheres{display:flex;flex-direction:column;gap:calc(var(--s) * 7px)}
.bp-where{display:flex;align-items:center;gap:calc(var(--s) * 12px);cursor:pointer;padding:calc(var(--s) * 1px) 0}
.bp-where .bp-glyph{flex:0 0 auto;width:calc(var(--s) * 50px);height:calc(var(--s) * 38px);overflow:visible}
.bp-where-text{min-width:0;flex:1 1 auto}
.bp-where .bp-choice{font-size:calc(var(--s) * 29px);margin-bottom:calc(var(--s) * 5px + 7px)}
.bp-where-note{font-weight:500;font-size:calc(var(--s) * 19px);color:${GRAPHITE};line-height:1.08;margin:calc(var(--s) * 1px) 0 0 calc(var(--s) * 3px)}
.bp-where.is-closed{cursor:default}
.bp-where.is-closed .bp-glyph{opacity:.35}
.bp-where.is-closed .bp-where-note{color:${FAINT}}
.bp-where:hover .bp-choice:not(.is-disabled) .bp-loop{stroke-dashoffset:0;opacity:1}
.bp-where:hover .bp-choice:not(.is-disabled) .bp-ul{opacity:0}
.bp-choice.is-pre .bp-loop{stroke-dashoffset:0;opacity:1}
.bp-choice.is-pre .bp-ul{opacity:0}
.bp-wheres:has(.bp-where:not(.is-closed):hover .bp-choice:not(.is-pre),.bp-choice:not(.is-pre):focus-visible) .bp-choice.is-pre .bp-loop{stroke-dashoffset:1;opacity:0}
.bp-wheres:has(.bp-where:not(.is-closed):hover .bp-choice:not(.is-pre),.bp-choice:not(.is-pre):focus-visible) .bp-choice.is-pre .bp-ul{opacity:1}

/* ---------------------------------------------------------------- step 6: a bird's band and home */
.bp-band{display:flex;align-items:center;gap:calc(var(--s) * 10px);margin:calc(var(--s) * 2px) 0 0;transform:rotate(var(--rot,0deg))}
.bp-band svg{flex:0 0 auto;width:calc(var(--s) * 30px);height:calc(var(--s) * 42px);overflow:visible}
.bp-band-colours{font-weight:600;font-size:calc(var(--s) * 22px);line-height:1.05}
.bp-home{margin-top:calc(var(--s) * 2px)}

/* ---------------------------------------------------------------- step 6: the sanctuary */
.bp-map{position:relative;background:#fdfbf4;padding:calc(var(--s) * 8px);margin:calc(var(--s) * 8px) calc(var(--s) * 4px) calc(var(--s) * 14px);box-shadow:0 1px 2px rgba(50,38,20,.3),0 6px 14px rgba(50,38,20,.14);transform:rotate(var(--rot,0deg))}
.bp-wide .bp-map{margin-right:12%}
.bp-plans-h{display:block;margin:0 0 calc(var(--s) * 10px)}
.bp-drawing{position:relative}
.bp-drawing>svg{display:block;width:100%;height:100%;overflow:visible}
.bp-drawing>canvas{position:absolute;inset:0;width:100%;height:100%;opacity:0;transition:opacity .45s ease}
.bp-drawing.is-drawn>canvas{opacity:1}
.bp-drawing.is-drawn>svg{visibility:hidden}
.bp-drawing.is-map>canvas,.bp-drawing.is-building>canvas{filter:saturate(1.15)}
.bp-drawing.is-building>canvas{mix-blend-mode:multiply}
.bp-drawing.is-map{width:100%;aspect-ratio:440/250}
.bp-lot-label{font-family:"${HAND}",cursive;font-weight:600;font-size:16px;fill:${GRAPHITE}}
.bp-lot-label.is-plan{fill:${FAINT}}
.bp-lot-label.is-locked{fill:${FAINT};opacity:.6}
.bp-reach .bp-print{display:block}
.bp-reach-num{font-weight:700;font-size:calc(var(--s) * 34px);line-height:1.05}
.bp-bar{position:relative;height:calc(var(--s) * 22px);margin:calc(var(--s) * 3px) 0 calc(var(--s) * 3px)}
.bp-reach-cap{font-size:calc(var(--s) * 19px);line-height:1.1}
.bp-facts{margin-top:calc(var(--s) * 10px)}
.bp-bldg{margin:calc(var(--s) * 10px) 0 calc(var(--s) * 12px)}
.bp-bldg+.bp-bldg::before{content:"";position:absolute;left:8%;right:8%;top:calc(var(--s) * -11px);height:1px;background:repeating-linear-gradient(90deg,rgba(90,80,66,.32) 0 7px,rgba(0,0,0,0) 7px 12px)}
.bp-bldg-top{display:flex;gap:calc(var(--s) * 12px);align-items:flex-start}
.bp-drawing.is-building{flex:0 0 auto;width:calc(var(--s) * 120px);height:calc(var(--s) * 90px);margin-top:calc(var(--s) * 4px)}
.bp-narrow .bp-drawing.is-building{width:calc(var(--s) * 96px);height:calc(var(--s) * 72px)}
.bp-bldg-text{flex:1 1 0;min-width:0}
.bp-bldg-head{display:flex;align-items:baseline;justify-content:space-between;gap:calc(var(--s) * 8px)}
.bp-bldg-name{font-weight:700;font-size:calc(var(--s) * 30px);line-height:1}
.bp-price{font-weight:700;font-size:calc(var(--s) * 25px);color:${RED};white-space:nowrap}
.bp-bldg-text .bp-print{display:block;margin:calc(var(--s) * 3px) 0 calc(var(--s) * 2px)}
.bp-bldg-blurb{font-weight:500;font-size:calc(var(--s) * 21px);line-height:1.1}
.bp-bldg-effect{font-weight:600;font-size:calc(var(--s) * 20px);color:#4d6b55;line-height:1.1;margin-top:calc(var(--s) * 3px)}
.bp-bldg-state{margin-top:calc(var(--s) * 6px)}
.bp-bldg-line{display:flex;flex-wrap:wrap;align-items:center;gap:0 .3em;font-weight:600;font-size:calc(var(--s) * 22px);line-height:1.2}
.bp-bldg-line svg{flex:0 0 auto}
.bp-bldg-line .bp-days{height:calc(var(--s) * 16px);width:auto;margin-left:.2em}
.bp-why{font-weight:500;color:${GRAPHITE}}
.bp-why.is-short{color:${RED}}
.bp-bldg-line.is-ask{font-weight:700;color:${INK}}
.bp-bldg-state .bp-choices{margin-top:calc(var(--s) * 3px)}
/* room for the red loop round "Yes, break ground" so it doesn't cross the question */
.bp-bldg-line.is-ask+.bp-choices{margin-top:calc(var(--s) * 13px);padding-left:calc(var(--s) * 8px)}
.bp-bldg-state .bp-choice{font-size:calc(var(--s) * 27px)}
.bp-bldg-state .bp-choice.is-quiet{font-size:calc(var(--s) * 24px)}
.bp-choice.is-spend{color:${RED}}
.bp-bldg.is-locked .bp-bldg-top{opacity:.55}
.bp-bldg.is-locked .bp-bldg-line{font-weight:500;color:${FAINT}}
.bp-bldg.is-open .bp-bldg-line{color:#3f5f46}

/* ---------------------------------------------------------------- step 6: a phone's scroll of pages */
/* a paper band at the top holds the close; the sheets scroll under it over the cover */
.bp-page.bp-scrollpage::after{inset:calc(var(--s) * 46px) 0 auto 0;height:calc(var(--s) * 14px);background:linear-gradient(180deg,rgba(60,45,25,.22),rgba(60,45,25,0));z-index:2}
.bp-scroller{position:absolute;inset:calc(var(--s) * 46px) 0 0 0;overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;scrollbar-width:none;display:flex;flex-direction:column;gap:calc(var(--s) * 9px);touch-action:pan-y;background:url(${cover}) repeat #3d4a3f;background-size:128px}
.bp-scroller::-webkit-scrollbar{display:none}
.bp-scroller>.bp-page{flex:0 0 auto;width:100%;height:auto}
.bp-leaf>.bp-inner{position:relative;inset:auto;padding:var(--pad-t) var(--pad-x) var(--pad-b)}
.bp-leaf:last-child{min-height:45%}
.bp-scrollpage>.bp-close{top:calc(var(--s) * 6px)}
.bp-leaf>.bp-inner{padding-top:calc(var(--pad-t) * .55)}
.bp-more svg.bp-down{transform:rotate(90deg);width:calc(var(--s) * 30px)}
@media (prefers-reduced-motion: reduce){.bp-root *{transition:none!important;animation:none!important}}
`;
  const el = document.createElement('style');
  el.setAttribute('data-birds-paper', '');
  el.textContent = css;
  document.head.appendChild(el);
}
