// Runs the scanner over the demo clip and counts, 10 frames per second. Needs Deno and ffmpeg.
//   deno run -A tools/check.ts
import "../docs/engine.js";
// deno-lint-ignore no-explicit-any
const g = globalThis as any; g.window = g;
await import("../docs/known-items.js");
const E = g.Engine, W = 560, H = 700, clip = new URL("../docs/demo.mp4", import.meta.url).pathname.replace(/^\/([A-Z]:)/i, "$1");
const items = g.KNOWN_ITEMS.map((i: { name: string; prints: unknown[] }) => ({ name: i.name, prints: i.prints.map(E.open) }));
// from this second on the card shows from behind another one, everything before it is other cards
const FROM = 3.3;
let seen = 0, hit = 0, other = 0, wrong = 0, ms = 0, n = 0; const row: string[] = [];
const all = (await new Deno.Command("ffmpeg", { args: ["-v", "error", "-i", clip, "-vf", `fps=10,scale=${W}:${H}:flags=area,format=gray`, "-f", "rawvideo", "-"], stdout: "piped" }).output()).stdout;
for (let k = 0; (k + 1) * W * H <= all.length; k++) {
  const s = k / 10, t0 = performance.now(), f = E.features(all.subarray(k * W * H, (k + 1) * W * H), W, H);
  let best = 0;
  for (const it of items) for (const p of it.prints) best = Math.max(best, E.locate(p, f)?.inliers ?? 0);
  ms += performance.now() - t0; n++; row.push(`${s.toFixed(1)}s ${best}`);
  if (s >= FROM) { seen++; if (best) hit++; } else { other++; if (best) wrong++; }
}
console.log(row.join("  "));
console.log(`the card found in ${hit} of ${seen} frames, wrong finds on other cards ${wrong} of ${other}, ${Math.round(ms / n)} ms per frame`);
