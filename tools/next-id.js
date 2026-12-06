import { load } from '../lib/load.js';
import { nextReviewId } from '../lib/reviews.js';

const D = load();
const max = (ids, re) => Math.max(0, ...ids.map((id) => Number((id.match(re) || [])[1] || 0)));
const source = max(Object.keys(D.sources), /^B(\d+)$/) + 1;
const task = max(D.research.map((r) => r.id || ''), /^R(\d+)$/) + 1;
console.log(`Volgende bron:  B${String(source).padStart(2, '0')}`);
console.log(`Volgende taak:  R${String(task).padStart(2, '0')}`);
console.log(`Volgende vraag: ${nextReviewId()}`);
