// The home page: the noise field (D-049). The computer screen it replaced is
// retired to computer.html; links into it (a computer sample, a tab, a dialog,
// the boot prompt or the dev tools) are sent there, so old links and the
// paused games' gallery checks still land on it.
const params = new URLSearchParams(location.search);
const sample = params.get('sample');
const computer = ['tab', 'dialog', 'boot', 'dev'].some((k) => params.has(k)) || (sample !== null && !sample.startsWith('field-'));

if (computer) location.replace(`computer.html${location.search}`);
else void import('./field/main.ts');
