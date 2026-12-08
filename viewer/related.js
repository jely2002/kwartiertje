// Shared by the engine (compare) and the viewer, so no DOM here.

// Plain words for "common ancestors a generations above one side and b above the other".
export function kin(a, b) {
  if (!a || !b) return a || b ? 'de een stamt af van de ander' : 'dezelfde persoon';
  if (a === 1 && b === 1) return 'broers of zussen';
  if (Math.min(a, b) === 1) return `${Math.max(a, b) === 2 ? 'oom of tante' : 'broer of zus van een voorouder'} en ${Math.max(a, b) === 2 ? 'neef of nicht' : 'nakomeling'}`;
  const n = Math.min(a, b) - 1;
  const off = Math.abs(a - b);
  return `neven of nichten in de ${n}e graad${off ? `, ${off} generatie${off === 1 ? '' : 's'} verschoven` : ''}`;
}
export const related = (e) => {
  if (Math.min(e.upA, e.upB) === 1 && Math.max(e.upA, e.upB) > 1) {
    const [elder, younger] = e.upA === 1 ? [e.nameA, e.nameB] : [e.nameB, e.nameA];
    return `${elder} is ${Math.max(e.upA, e.upB) === 2 ? 'oom of tante' : 'broer of zus van een voorouder'} van ${younger}, via ${e.via}`;
  }
  return `${kin(e.upA, e.upB)} via ${e.via}`;
};

