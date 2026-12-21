(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const usd = (v) => "$" + Math.round(v).toLocaleString("en-US");
  const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
  const link = (v) => { const h = Astra.host(v || ""); return h ? (/^https?:\/\//i.test(v) ? v : "https://" + v) : ""; };
  const store = {
    get(k, d) { try { return JSON.parse(localStorage.getItem("treasure." + k)) ?? d; } catch { return d; } },
    set(k, v) { try { localStorage.setItem("treasure." + k, JSON.stringify(v)); return true; } catch { return false; } },
  };

  // ---------- price sites ----------
  let slots = store.get("sites", null) || (window.PRICE_SITES || []).slice();
  while (slots.length < 5) slots.push("");
  const sites = () => [...new Set(slots.map(Astra.host).filter((h) => h.includes(".")))];
  function drawSlots() {
    $("slots").replaceChildren(...slots.map((v, i) => {
      const note = el("small"), input = el("input", { value: v, placeholder: "Paste a link to a site with prices", inputMode: "url", spellcheck: false });
      input.setAttribute("aria-label", "Price site " + (i + 1));
      const li = el("li", {}, input, note);
      const show = () => { const t = input.value.trim(), h = Astra.host(t), ok = h.includes("."); li.className = ok ? "set" : t ? "bad" : ""; note.textContent = ok ? h + " is attached" : t ? "This is not a link to a site" : ""; };
      input.addEventListener("input", () => { slots[i] = input.value.trim(); store.set("sites", slots); show(); siteCount(); });
      show();
      return li;
    }));
    siteCount();
  }
  function siteCount() {
    const n = sites().length;
    $("slotText").textContent = n ? n + (n === 1 ? " price site attached" : " price sites attached") : "No price sites attached yet";
    $("slotGo").textContent = n ? "Change" : "Attach";
  }
  $("addSlot").onclick = () => { slots.push(""); drawSlots(); $("slots").lastChild.querySelector("input").focus(); };
  const copy = async (text, done) => { try { await navigator.clipboard.writeText(text); toast(done); } catch { toast("The browser blocked copying. Select the text and copy it by hand", false); } };
  $("copySites").onclick = () => copy("// Links to sites with prices of collectibles. Astra searches only these.\nwindow.PRICE_SITES = [\n" + slots.map((s) => "  " + JSON.stringify(s) + ",").join("\n") + "\n];\n", "Copied, put it into docs/price-sites.js");

  // ---------- known items ----------
  const worker = new Worker("worker.js");
  let mine = store.get("items", []);
  const known = () => [...(window.KNOWN_ITEMS || []), ...mine];
  function loadItems() {
    worker.postMessage({ items: known().map((i) => ({ id: i.id, prints: i.prints })) });
    $("sItems").textContent = known().length;
    $("known").replaceChildren(...known().map((i) => {
      const s = i.sold[0], own = mine.includes(i);
      const li = el("li", {}, ...(i.thumb ? [el("img", { src: i.thumb, alt: "" })] : []), el("span", {}, i.name, el("small", { textContent: s && s.usd ? "Sold for " + usd(s.usd) + (s.shop ? ", " + s.shop : "") : "No price yet" })));
      if (own) { const b = el("button", { type: "button", textContent: "Forget it" }); b.onclick = () => { mine = mine.filter((m) => m !== i); store.set("items", mine); loadItems(); }; li.append(b); }
      return li;
    }));
  }

  // ---------- picture source ----------
  const vid = $("vid"), view = $("view"), g = view.getContext("2d");
  const small = document.createElement("canvas"), sg = small.getContext("2d", { willReadFrequently: true });
  let mode = "demo", stream = null, blob = "", still = null, W = 720, H = 900, sentAt = 0, busy = false, lag = 260, seq = 0, frozen = null, asks = {};
  let ring = [], hist = [], lock = null, lastHit = 0, dots = null, over = null;
  const RING = 16;
  const status = (t, bad = false) => { $("status").textContent = t; $("status").classList.toggle("bad", bad); };

  const cut = (w, h) => mode === "camera" ? [Math.min(w, h * .8), Math.min(h, w * 1.25)] : [w, h];
  function size(w, h) { // a photo or a video is scanned whole, the camera fills the window
    const s = Math.min(1, 1000 / Math.max(w, h)), [a, b] = cut(w, h);
    W = Math.round(a * s); H = Math.round(b * s);
    view.width = W; view.height = H;
    const k = Math.sqrt(392000 / (W * H)); small.width = Math.round(W * k); small.height = Math.round(H * k);
    ring = Array.from({ length: RING }, () => { const c = document.createElement("canvas"); c.width = W; c.height = H; return { c, g: c.getContext("2d"), t: -1 }; });
    reset();
  }
  function spot() { const cw = view.clientWidth, ch = view.clientHeight, s = Math.min(cw / W, ch / H); return { s, x: (cw - W * s) / 2, y: (ch - H * s) / 2 }; }
  function reset() { hist = []; lock = null; dots = null; seq++; busy = false; asks = {}; $("tag").hidden = true; panel(null); clearBoxes(); }
  function put(ctx, src, sw, sh) { const [w, h] = cut(sw, sh); ctx.drawImage(src, (sw - w) / 2, (sh - h) / 2, w, h, 0, 0, W, H); }
  function stopCam() { stream?.getTracks().forEach((t) => t.stop()); stream = null; vid.srcObject = null; }
  function free() { if (blob) URL.revokeObjectURL(blob); blob = ""; still = null; frozen = null; }
  let job = 0; // the last choice wins, a slower earlier one is dropped
  async function play(src, name, my) {
    vid.src = src; vid.loop = true;
    await new Promise((ok, no) => { vid.onloadeddata = ok; vid.onerror = () => no(new Error("This video does not open in the browser")); });
    if (my !== job) return;
    mode = name; size(vid.videoWidth, vid.videoHeight); await vid.play().catch(() => {});
  }
  async function demo() { const my = ++job; stopCam(); free(); $("demo").hidden = true; status(""); $("cam").textContent = "Turn on the camera"; await play("demo.mp4", "demo", my); }
  $("demo").onclick = () => demo().catch(() => {});
  $("cam").onclick = async () => {
    if (stream) return demo();
    const my = ++job; status("Asking for the camera");
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } } });
      if (my !== job) return s.getTracks().forEach((t) => t.stop());
      free(); stream = s; vid.removeAttribute("src"); vid.srcObject = s;
      await new Promise((r) => vid.onloadedmetadata = r); if (my !== job) return; await vid.play();
      mode = "camera"; size(vid.videoWidth, vid.videoHeight); status(""); $("cam").textContent = "Turn off the camera"; $("demo").hidden = false;
      if (innerWidth <= 1020) $("viewer").scrollIntoView({ block: "center" });
    } catch (e) { if (my === job) status(e.name === "NotAllowedError" ? "The camera is blocked. Allow it in the browser and press again" : "No camera here. Choose a photo or a video", true); }
  };
  $("pick").onclick = () => $("file").click();
  $("file").onchange = (e) => { const f = e.target.files[0]; e.target.value = ""; if (f) open(f); };
  async function open(f) {
    const my = ++job;
    try {
      if (f.type.startsWith("video/")) { stopCam(); free(); blob = URL.createObjectURL(f); await play(blob, "video", my); if (my !== job) return; }
      else { const pic = await createImageBitmap(f); if (my !== job) return; stopCam(); vid.removeAttribute("src"); vid.load(); vid.pause(); free(); mode = "photo"; still = pic; size(pic.width, pic.height); }
      status(""); $("cam").textContent = "Turn on the camera"; $("demo").hidden = false;
    } catch { if (my !== job) return; status("This file does not open. Try a JPG, PNG or MP4", true); $("demo").hidden = false; }
  }
  const V = $("viewer");
  for (const n of ["dragenter", "dragover"]) V.addEventListener(n, (e) => { e.preventDefault(); V.classList.add("over"); });
  for (const n of ["dragleave", "drop"]) V.addEventListener(n, (e) => { e.preventDefault(); V.classList.remove("over"); });
  V.addEventListener("drop", (e) => { const f = e.dataTransfer.files[0]; if (f) open(f); });

  // ---------- one look ----------
  function look(src, t) {
    busy = true; sentAt = performance.now();
    sg.drawImage(src, 0, 0, small.width, small.height);
    const px = Engine.gray(sg.getImageData(0, 0, small.width, small.height).data, small.width, small.height);
    worker.postMessage({ gray: px.buffer, w: small.width, h: small.height, n: seq, t }, [px.buffer]);
  }
  worker.onmessage = ({ data }) => {
    if (data.print) return printed(data);
    if (data.n !== seq) return;
    busy = false;
    const k = W / small.width, hit = data.hits[0] || null;
    lag += (Math.min(520, performance.now() - sentAt + 40) - lag) * .3;
    dots = data.xy; dots.k = k;
    $("sPoints").textContent = data.points; $("sMs").textContent = Math.round(data.ms) + " ms";
    hist.push({ t: data.t, id: hit?.id, n: hit?.inliers, quad: hit?.quad.map(([x, y]) => [x * k, y * k]), pts: hit?.pts });
    if (hist.length > 24) hist.shift();
    if (hit) {
      lastHit = performance.now();
      const twice = still || hist.at(-2)?.id === hit.id;
      if (twice && lock !== hit.id) { lock = hit.id; panel(known().find((i) => i.id === hit.id)); }
      if (lock === hit.id) { $("fMatch").textContent = hit.inliers + " points match"; straighten(data.t, hist.at(-1).quad); }
    } else if (lock && performance.now() - lastHit > 900) { lock = null; panel(null); }
  };
  function quadAt(t) { // the outline sits on the exact frame, between two looks it moves with the card
    let a = null, b = null;
    for (const h of hist) { if (h.t <= t) a = h; else { b = h; break; } }
    if (a?.quad && b?.quad && a.id === b.id) { const u = (t - a.t) / (b.t - a.t); return { ...(u < .5 ? a : b), quad: a.quad.map((p, i) => [p[0] + (b.quad[i][0] - p[0]) * u, p[1] + (b.quad[i][1] - p[1]) * u]) }; }
    if (a?.quad && !b && t - a.t < 350) return a;
    return null;
  }
  function square(q) { // unit square -> quad
    const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q, sx = x0 - x1 + x2 - x3, sy = y0 - y1 + y2 - y3, dx1 = x1 - x2, dx2 = x3 - x2, dy1 = y1 - y2, dy2 = y3 - y2, d = dx1 * dy2 - dx2 * dy1;
    const gg = (sx * dy2 - dx2 * sy) / d, hh = (dx1 * sy - sx * dy1) / d;
    return [x1 - x0 + gg * x1, x3 - x0 + hh * x3, x0, y1 - y0 + gg * y1, y3 - y0 + hh * y3, y0, gg, hh];
  }
  let flatAt = 0;
  function straighten(t, quad) {
    const now = performance.now(); if (now - flatAt < 400 && !still) return; flatAt = now;
    const f = still ? ring[0] : ring.reduce((a, b) => Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a);
    const src = f.g.getImageData(0, 0, W, H).data, c = $("flat"), o = c.getContext("2d"), out = o.createImageData(c.width, c.height), h = square(quad);
    for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
      const [px, py] = Engine.project(h, (x + .5) / c.width, (y + .5) / c.height), X = Math.min(W - 1, Math.max(0, px | 0)), Y = Math.min(H - 1, Math.max(0, py | 0)), i = (Y * W + X) * 4, j = (y * c.width + x) * 4;
      out.data[j] = src[i]; out.data[j + 1] = src[i + 1]; out.data[j + 2] = src[i + 2]; out.data[j + 3] = 255;
    }
    o.putImageData(out, 0, 0);
  }

  // ---------- drawing ----------
  let lastT = -1, slot = 0, tagW = 0;
  function tick(now) {
    requestAnimationFrame(tick);
    if (!ring.length) return;
    let shown;
    if (still) {
      if (ring[0].t < 0) { put(ring[0].g, still, still.width, still.height); ring[0].t = 0; look(ring[0].c, 0); }
      shown = ring[0];
    } else if (frozen) shown = frozen;
    else {
      if (vid.readyState >= 2 && vid.currentTime !== lastT) {
        lastT = vid.currentTime; const f = ring[slot = (slot + 1) % RING];
        put(f.g, vid, vid.videoWidth, vid.videoHeight); f.t = now;
        if (!busy && !document.hidden) look(f.c, now);
      }
      // show the picture as late as one look takes, so the outline never trails behind the card
      const want = now - lag; shown = null;
      for (const f of ring) if (f.t >= 0 && f.t <= want && (!shown || f.t > shown.t)) shown = f;
      if (!shown) for (const f of ring) if (f.t >= 0 && (!shown || f.t < shown.t)) shown = f;
    }
    if (!shown) return;
    g.drawImage(shown.c, 0, 0);
    const u = 1 / spot().s * .9, seen = lock && !frozen ? quadAt(still ? 0 : shown.t) : null, hit = seen?.id === lock ? seen : null;
    if (!hit && dots && !frozen) { // searching, corners light up as the line passes
      const y = ((now / 1900) % 1.15) * H; g.fillStyle = "#fff";
      for (let i = 0; i < dots.length; i += 2) { const dy = y - dots[i + 1] * dots.k; g.globalAlpha = dy > 0 && dy < H * .3 ? 1 - dy / (H * .3) * .75 : .25; const r = (dy > 0 && dy < 60 ? 2.6 : 1.5) * u; g.fillRect(dots[i] * dots.k - r, dots[i + 1] * dots.k - r, 2 * r, 2 * r); }
      const grad = g.createLinearGradient(0, y - 90 * u, 0, y); grad.addColorStop(0, "rgba(255,255,255,0)"); grad.addColorStop(1, "rgba(255,255,255,.3)");
      g.globalAlpha = 1; g.fillStyle = grad; g.fillRect(0, y - 90 * u, W, 90 * u); g.fillStyle = "#fff"; g.fillRect(0, y, W, 1.5 * u);
    }
    if (hit) {
      const h = square(hit.quad), y = (now / 1300) % 1;
      g.fillStyle = "#5dffb0";
      for (const [x, v] of hit.pts) { const [px, py] = Engine.project(h, x, v), near = Math.abs(v - y) < .06, r = (near ? 4 : 2.2) * u; g.fillRect(px - r, py - r, 2 * r, 2 * r); }
      const line = (a, b, w, c) => { g.beginPath(); g.moveTo(...Engine.project(h, ...a)); g.lineTo(...Engine.project(h, ...b)); g.lineWidth = w * u; g.strokeStyle = c; g.stroke(); };
      line([0, y], [1, y], 2, "rgba(93,255,176,.9)");
      const C = [[0, 0], [1, 0], [1, 1], [0, 1]];
      C.forEach((a, i) => line(a, C[(i + 1) % 4], 1.5, "#fff"));
      g.lineCap = "round"; C.forEach(([x, v]) => { const sx = x ? -.14 : .14, sy = v ? -.1 : .1; line([x, v], [x + sx, v], 5, "#5dffb0"); line([x, v], [x, v + sy], 5, "#5dffb0"); });
      const at = spot(), top = at.y + Math.min(...hit.quad.map((p) => p[1])) * at.s, mid = at.x + hit.quad.reduce((a, p) => a + p[0], 0) / 4 * at.s, w = $("tag").offsetWidth;
      const x = Math.max(8, Math.min(view.clientWidth - w - 8, mid - w / 2)), yy = Math.max(8, top - $("tag").offsetHeight - 10);
      $("tag").style.transform = `translate(${x}px,${yy}px)`; $("tag").hidden = false;
    } else $("tag").hidden = true;
    if (over) { const y = ((now / 1400) % 1.2) * H; g.fillStyle = "rgba(8,18,24,.25)"; g.fillRect(0, 0, W, H); const grad = g.createLinearGradient(0, y - 160 * u, 0, y); grad.addColorStop(0, "rgba(255,255,255,0)"); grad.addColorStop(1, "rgba(255,255,255,.55)"); g.fillStyle = grad; g.fillRect(0, y - 160 * u, W, 160 * u); }
  }

  // ---------- result ----------
  function gain(it) {
    const box = $("fGain"), v = it ? asks[it.id] ?? null : null;
    if (!it || !it.value) { box.textContent = ""; return; }
    box.textContent = v === null ? "Type the sticker price to see the difference" : it.value > v ? usd(it.value - v) + " more than the sticker" : "The sticker is not below the last sale";
  }
  function panel(it) {
    $("looking").hidden = !!it; $("found").hidden = !it;
    if (!it) return;
    const s = it.sold[0];
    if (asks[it.id] === undefined && mode === "demo" && !mine.includes(it)) asks[it.id] = 30; // the sticker in the clip says $30
    $("fName").textContent = it.name; $("fValue").textContent = it.value ? usd(it.value) : "No price yet";
    $("fWhat").textContent = s ? ["Last sold", s.what, "on " + (s.shop || "your link")].filter(Boolean).join(" ") : "";
    $("fAsk").value = asks[it.id] ?? ""; $("fCheck").textContent = it.check || "Check it is real before you pay.";
    $("tag").textContent = (it.short || it.name) + (it.value ? " · " + usd(it.value) : "");
    $("fSold").replaceChildren(...it.sold.filter((x) => x.usd).map((x) => row(x.shop, [x.what, x.when].filter(Boolean).join(", "), usd(x.usd), x.url)));
    gain(it); note({ key: it.id, name: it.short || it.name, sub: s?.shop ? "Sold on " + s.shop : "One of yours", price: it.value, url: link(s?.url) });
  }
  $("fAsk").oninput = (e) => { if (lock) asks[lock] = e.target.value === "" ? null : Math.max(0, +e.target.value); gain(known().find((i) => i.id === lock)); };
  function row(name, sub, price, url) {
    const body = [el("b", { textContent: name }), el("small", { textContent: sub }), el("i", { textContent: price })], u = link(url);
    return el("li", {}, u ? el("a", { href: u, target: "_blank", rel: "noopener noreferrer" }, ...body) : el("div", {}, ...body));
  }
  const finds = new Map();
  function note(f) {
    finds.delete(f.key); finds.set(f.key, f); $("log").hidden = false;
    $("finds").replaceChildren(...[...finds.values()].reverse().slice(0, 12).map((x) => row(x.name, x.sub, x.price ? usd(x.price) : "no sale", x.url)));
  }

  // ---------- Astra ----------
  const clearBoxes = () => { $("boxes").replaceChildren(); frozen = null; $("ask").textContent = "Ask Astra about this frame"; };
  let call = null;
  $("ask").onclick = async () => {
    if (call) { call.abort(); return; }
    if ($("boxes").childElementCount || frozen) { clearBoxes(); status(""); return; }
    const key = $("key").value.trim(), list = sites();
    if (!key) { $("sites").scrollIntoView(); $("key").focus({ preventScroll: true }); toast(list.length ? "Paste your OpenAI key first" : "Attach price sites and paste your OpenAI key first", false); return; }
    const f = still ? ring[0] : ring.reduce((a, b) => b.t > a.t ? b : a), c = document.createElement("canvas"); c.width = W; c.height = H; c.getContext("2d").drawImage(f.c, 0, 0);
    frozen = { c, t: f.t }; over = true; call = new AbortController(); $("ask").textContent = "Stop";
    status(list.length ? "Astra is checking " + list.length + (list.length === 1 ? " price site" : " price sites") : "Astra is looking, no price sites attached");
    const timer = setTimeout(() => call?.abort("slow"), 180000);
    try {
      const r = await Astra.scan({ image: c.toDataURL("image/jpeg", .9), key, sites: list, signal: call.signal });
      const at = spot(); $("boxes").style.cssText = `left:${at.x}px;top:${at.y}px;width:${W * at.s}px;height:${H * at.s}px`;
      $("boxes").replaceChildren(...r.items.map((i) => {
        const [x0, y0, x1, y1] = i.box.map((v) => Math.max(0, Math.min(1000, v)) / 10), b = el("div", { className: "box" + (i.sold_price ? " paid" : "") + (y0 < 7 ? " low" : "") }, el("span", { textContent: i.name + (i.sold_price ? " · " + usd(i.sold_price) : "") }));
        b.style.cssText = `left:${x0}%;top:${y0}%;width:${Math.max(3, x1 - x0)}%;height:${Math.max(3, y1 - y0)}%`; return b;
      }));
      r.items.forEach((i) => note({ key: "astra " + i.name, name: i.name, sub: [i.asking !== null ? "Asks " + usd(i.asking) : "", i.shop ? "sold on " + i.shop + (i.sold_when ? ", " + i.sold_when : "") : "no sale on your sites", i.check].filter(Boolean).join(". "), price: i.sold_price, url: i.sold_url }));
      status((r.items.length ? "Astra named " + r.items.length + (r.items.length === 1 ? " thing" : " things") : "Astra found nothing it can name") + (r.cost ? ", $" + r.cost.toFixed(2) + " for tokens" : "")); $("ask").textContent = "Keep scanning";
    } catch (e) { const stopped = call.signal.aborted; clearBoxes(); status(stopped ? (call.signal.reason === "slow" ? "Astra took too long. Try again" : "") : e instanceof TypeError ? "No connection to OpenAI" : e.message, !stopped); }
    finally { clearTimeout(timer); call = null; over = null; }
  };

  // ---------- teach it an item ----------
  let shot = null, rect = null, waiting = null;
  const crop = $("crop"), cg = crop.getContext("2d");
  $("shotPick").onclick = $("shotNew").onclick = () => $("shotFile").click();
  $("shotFile").onchange = async (e) => {
    const f = e.target.files[0]; e.target.value = ""; if (!f) return;
    try { shot = await createImageBitmap(f); } catch { return toast("This photo does not open. Try a JPG or PNG", false); }
    const s = Math.min(1, 1100 / Math.max(shot.width, shot.height)); crop.width = shot.width * s; crop.height = shot.height * s;
    rect = [0, 0, crop.width, crop.height]; $("shot").classList.add("has"); $("shotNew").hidden = false; drawCrop();
  };
  function drawCrop() {
    const [x, y, w, h] = rect, u = crop.width / (crop.clientWidth || crop.width);
    cg.drawImage(shot, 0, 0, crop.width, crop.height); cg.fillStyle = "rgba(8,18,24,.6)";
    cg.beginPath(); cg.rect(0, 0, crop.width, crop.height); cg.rect(x, y, w, h); cg.fill("evenodd");
    cg.lineWidth = 3 * u; cg.strokeStyle = "#5dffb0"; cg.strokeRect(x + 1.5 * u, y + 1.5 * u, w - 3 * u, h - 3 * u); cg.fillStyle = "#5dffb0";
    for (const [a, b] of [[x, y], [x + w, y], [x, y + h], [x + w, y + h]]) { cg.beginPath(); cg.arc(a, b, 11 * u, 0, 7); cg.fill(); }
  }
  let grab = null;
  const at = (e) => { const r = crop.getBoundingClientRect(), k = crop.width / r.width; return [(e.clientX - r.left) * k, (e.clientY - r.top) * k, k]; };
  crop.onpointerdown = (e) => {
    const [px, py] = at(e), [x, y, w, h] = rect, c = [[x, y], [x + w, y], [x, y + h], [x + w, y + h]];
    const i = c.map((p) => Math.hypot(p[0] - px, p[1] - py)).reduce((b, d, n, a) => d < a[b] ? n : b, 0);
    grab = c[3 - i]; crop.setPointerCapture(e.pointerId); crop.onpointermove(e);
  };
  crop.onpointermove = (e) => {
    if (!grab) return; let [px, py] = at(e); px = Math.max(0, Math.min(crop.width, px)); py = Math.max(0, Math.min(crop.height, py));
    const min = 60; if (Math.abs(px - grab[0]) < min) px = grab[0] + (px < grab[0] || grab[0] + min > crop.width ? -min : min); if (Math.abs(py - grab[1]) < min) py = grab[1] + (py < grab[1] || grab[1] + min > crop.height ? -min : min);
    rect = [Math.min(px, grab[0]), Math.min(py, grab[1]), Math.abs(px - grab[0]), Math.abs(py - grab[1])]; drawCrop();
  };
  crop.onpointerup = crop.onpointercancel = () => { grab = null; };
  $("form").onsubmit = (e) => {
    e.preventDefault();
    const name = $("tName").value.trim(), price = +$("tPrice").value || 0, url = $("tLink").value.trim();
    if (!shot) return toast("Choose a photo of the item first", false);
    if (!name) { $("tName").focus(); return toast("Write what it is", false); }
    if (url && !link(url).includes(".")) { $("tLink").focus(); return toast("This is not a link to a sale", false); }
    const k = shot.width / crop.width, [x, y, w, h] = rect, w2 = 360, h2 = Math.max(80, Math.min(900, Math.round(360 * h / w))), c = document.createElement("canvas"); c.width = w2; c.height = h2;
    const q = c.getContext("2d", { willReadFrequently: true }); q.imageSmoothingQuality = "high"; q.drawImage(shot, x * k, y * k, w * k, h * k, 0, 0, w2, h2);
    const t = document.createElement("canvas"); t.width = 80; t.height = 108; t.getContext("2d").drawImage(c, 0, 0, 80, 108);
    waiting = { id: "mine-" + Date.now(), name, short: name.length > 34 ? name.slice(0, 33) + "…" : name, value: price, thumb: t.toDataURL("image/jpeg", .8), sold: price ? [{ shop: Astra.host(url) || "Your price", what: "", when: "", usd: price, url: link(url) }] : [] };
    const px = Engine.gray(q.getImageData(0, 0, w2, h2).data, w2, h2); worker.postMessage({ print: px.buffer, w: w2, h: h2 }, [px.buffer]);
  };
  function printed({ print }) {
    if (!waiting) return;
    if (print.n < 120) { waiting = null; return toast("Too few details in this photo. Take it closer, straight and in good light", false); }
    waiting.prints = [print]; mine.push(waiting); waiting = null;
    const saved = store.set("items", mine); loadItems();
    $("form").reset(); shot = null; $("shot").classList.remove("has"); $("shotNew").hidden = true;
    if (still) { ring[0].t = -1; reset(); }
    toast(saved ? "Got it, now show it the table" : "Got it for this tab, the browser has no room to keep it", false);
  }

  // ---------- the rest ----------
  let toastT;
  function toast(text, follow = true) { $("toastText").textContent = text; $("toast").classList.toggle("plain", !follow); $("toast").classList.add("on"); clearTimeout(toastT); toastT = setTimeout(() => $("toast").classList.remove("on"), follow ? 6000 : 3800); }
  fetch("PROMPT.md").then((r) => r.ok ? r.text() : "").then((t) => { $("prompt").textContent = t.trim(); });
  $("copyPrompt").onclick = () => copy($("prompt").textContent, "Copied, paste it into your AI");
  document.addEventListener("visibilitychange", () => { if (still || (!vid.src && !vid.srcObject)) return; document.hidden ? vid.pause() : vid.play().catch(() => {}); });
  drawSlots(); loadItems(); requestAnimationFrame(tick);
  demo().catch(() => status("The clip did not load. Turn on the camera or choose a photo", true));
  window.treasure = { get state() { return { mode, lock, looks: hist.length, last: hist.at(-1), lag, sites: sites(), known: known().length, frozen: !!frozen }; }, open };
})();
