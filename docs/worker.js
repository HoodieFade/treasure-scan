// matching runs here so the picture never freezes
importScripts("engine.js");
let items = [];
onmessage = ({ data }) => {
  if (data.items) { items = data.items.map((it) => ({ id: it.id, prints: it.prints.map(Engine.open) })); return; }
  if (data.print) { postMessage({ print: Engine.print(new Uint8Array(data.print), data.w, data.h, 500), key: data.key }); return; }
  const t = performance.now(), frame = Engine.features(new Uint8Array(data.gray), data.w, data.h), hits = [];
  for (const it of items) {
    let best = null;
    for (const p of it.prints) { const r = Engine.locate(p, frame); if (r && (!best || r.inliers > best.inliers)) best = r; }
    if (best) hits.push({ id: it.id, ...best });
  }
  hits.sort((a, b) => b.inliers - a.inliers);
  postMessage({ hits, xy: frame.xy, points: frame.n, ms: performance.now() - t, n: data.n, t: data.t }, [frame.xy.buffer]);
};
