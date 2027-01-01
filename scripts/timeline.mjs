// Project timeline. The start is fixed; the elapsed time is computed when you run
// this, so the number in the README is never typed by hand.
//   npm run timeline
const START = process.env.PROJECT_START || '2026-12-25T16:15:00+05:30';

const start = new Date(START);
const now = new Date();
const ms = now.getTime() - start.getTime();
const days = Math.floor(ms / 86400000);
const hours = Math.floor((ms % 86400000) / 3600000);
const minutes = Math.floor((ms % 3600000) / 60000);

const fmt = (d) => d.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' });
console.log(`Start:   ${fmt(start)} IST`);
console.log(`Now:     ${fmt(now)} IST`);
console.log(`Elapsed: ${days} days ${hours} hours ${minutes} minutes`);
