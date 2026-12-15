// Reversi – Computer rechnet im Hintergrund, damit die Oberfläche flüssig bleibt.
importScripts('reversi.js');
self.onmessage = e => {
  const { id, pos, depth, time, noise, exact } = e.data;
  self.postMessage({ id, move: Reversi.findBest(pos, depth, time, noise, exact) });
};
