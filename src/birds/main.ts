// birds.html: the bird feeding game, on its own for now (Riley, 2026-12-07).
// ?view=lab shows the models in the sketchbook look; ?view=avian shows the
// phone app full size; ?view=phone the whole phone (home screen, Avian, Perchance); ?view=paper the paper pages (morning, evening, journal);
// anything else plays the game.
const view = new URLSearchParams(location.search).get('view');
const root = document.getElementById('app') as HTMLElement;

if (view === 'lab') {
  void import('./render/lab.ts').then((m) => m.mountLab(root));
} else if (view === 'avian') {
  void import('./avian/dev.ts').then((m) => m.mountAvianDev(root));
} else if (view === 'phone') {
  // step 6: the phone's home screen, Avian and Perchance (src/birds/phone/dev.ts)
  void import('./phone/dev.ts').then((m) => m.mountPhoneDev(root));
} else if (view === 'paper') {
  void import('./ui/dev.ts').then((m) => m.mountPaperDev(root));
} else {
  void import('./game.ts').then((m) => m.mountGame(root));
}
