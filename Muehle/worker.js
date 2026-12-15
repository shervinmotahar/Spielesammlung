// Mühle – Computer rechnet im Hintergrund, damit die Oberfläche flüssig bleibt.
importScripts('muehle.js');
self.onmessage = e => {
  const { id, pos, depth, time, noise, seen } = e.data;
  self.postMessage({ id, move: Muehle.findBest(pos, depth, time, noise, seen) });
};
