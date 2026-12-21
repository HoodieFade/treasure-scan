// Turns a photo of an item into a fingerprint the scanner can recognise. Only points are saved, not the photo.
// Needs Deno and ffmpeg.   deno run -A tools/make-items.ts photo.jpg [crop=w:h:x:y]
import "../docs/engine.js";
// deno-lint-ignore no-explicit-any
const E = (globalThis as any).Engine;
export async function gray(file: string, vf: string) {
  const { stdout, stderr, success } = await new Deno.Command("ffmpeg", { args: ["-v", "error", "-i", file, "-vf", vf + ",format=gray", "-frames:v", "1", "-f", "rawvideo", "-"], stdout: "piped", stderr: "piped" }).output();
  if (!success) throw new Error(new TextDecoder().decode(stderr));
  return stdout;
}
export async function fingerprint(file: string, crop = "") {
  const W = 360, px = await gray(file, `${crop ? crop + "," : ""}scale=${W}:-1:flags=area`);
  return E.print(px, W, px.length / W, 500);
}
if (import.meta.main) console.log(JSON.stringify(await fingerprint(Deno.args[0], Deno.args[1])));
