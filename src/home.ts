// The home page: the opening from the script (draft 4, D-052), played from
// God's room. The noise field it replaced is kept at field.html and the
// computer screen before that at computer.html; links into either (a field
// sample, a computer sample, a tab, a dialog, the boot prompt or the dev
// tools) are sent there, so old links and the paused games' checks still land.
const params = new URLSearchParams(location.search);
const sample = params.get('sample');
const computer = ['tab', 'dialog', 'boot', 'dev'].some((k) => params.has(k)) || (sample !== null && !sample.startsWith('field-') && !params.has('scene') && !sample.startsWith('opening'));
const field = sample !== null && sample.startsWith('field-');

if (computer) location.replace(`computer.html${location.search}`);
else if (field) location.replace(`field.html${location.search}`);
else void import('./opening/main.ts');
