// Klawiatura, pilot Bluetooth i pedał. Każdy z nich wysyła zwykłe klawisze.
export const ACTIONS = [['toggle', 'Start i stop'], ['back', 'Cofnij o 5 sekund'], ['forward', 'Dalej o 5 sekund'], ['faster', 'Szybciej'], ['slower', 'Wolniej'], ['begin', 'Od początku'], ['record', 'Nagrywanie'], ['mark', 'Znacznik']];
const STD = { toggle: [' ', 'Enter', 'MediaPlayPause'], back: ['ArrowLeft', 'PageUp', 'MediaTrackPrevious'], forward: ['ArrowRight', 'PageDown', 'MediaTrackNext'], faster: ['ArrowUp'], slower: ['ArrowDown'], begin: ['Home'], record: ['r'], mark: ['m'] };
const NAMES = { ' ': 'Spacja', ArrowLeft: 'Strzałka w lewo', ArrowRight: 'Strzałka w prawo', ArrowUp: 'Strzałka w górę', ArrowDown: 'Strzałka w dół', PageUp: 'Page Up', PageDown: 'Page Down', MediaPlayPause: 'Odtwarzanie', MediaTrackNext: 'Następny utwór', MediaTrackPrevious: 'Poprzedni utwór' };
export const keyName = k => NAMES[k] || k.toUpperCase();
export const keysFor = (own, a) => own[a] ? [own[a]] : STD[a].filter(k => !Object.values(own).includes(k));
export function actionFor(own, key) { const k = key.length === 1 ? key.toLowerCase() : key; return (ACTIONS.find(([a]) => keysFor(own, a).includes(k)) || [])[0]; }
