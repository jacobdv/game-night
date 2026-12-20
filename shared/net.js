// Game Night networking. The TV page hosts a room; phones join it with a 4-letter code.
// Every device connects OUT to free public MQTT relays over secure WebSockets, so it works on any
// network (home Wi-Fi with strict routers, guest Wi-Fi, cellular). No accounts, no backend of our own.
// Messages go to two relays at once and are de-duplicated, so one relay being down doesn't stop a game.

const BASE = new URL(".", import.meta.url).href;
const MQTT_SRC = BASE + "vendor/mqtt.min.js";
const LET = "BCDFGHJKLMNPQRSTVWXZ";
// window.GN_MQTT can override the relay list (used for local testing).
const RELAYS = () => window.GN_MQTT || ["wss://broker.hivemq.com:8884/mqtt", "wss://broker.emqx.io:8084/mqtt"];
const BEAT = 4000, GONE = 14000;

let loading = null;
function loadMqtt() {
  if (window.mqtt) return Promise.resolve();
  if (!loading) loading = new Promise((res, rej) => {
    const s = document.createElement("script");
    s.src = MQTT_SRC; s.onload = res; s.onerror = () => { loading = null; rej(new Error("Could not load MQTT")); };
    document.head.appendChild(s);
  });
  return loading;
}

export const newCode = () => Array.from({ length: 4 }, () => LET[Math.floor(Math.random() * LET.length)]).join("");
export const validCode = c => new RegExp(`^[${LET}]{4}$`).test(c || "");
const rid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
const roomTopic = (game, code) => `jdv-gamenight/v2/${game}/${code}`.toLowerCase();

// A stable id for this phone, so a reconnect is the same player.
export function clientId() {
  let id = null;
  try { id = localStorage.getItem("gnClient"); } catch (e) {}
  if (!id) { id = rid(); try { localStorage.setItem("gnClient", id); } catch (e) {} }
  return id;
}

// One logical connection over several relays. onUp(count) fires when the number of connected relays changes.
function bus(subs, will, onMsg, onUp) {
  const seen = new Set(), order = [];
  const fresh = i => { if (!i || seen.has(i)) return false; seen.add(i); order.push(i); if (order.length > 600) seen.delete(order.shift()); return true; };
  const count = () => clients.filter(c => c.connected).length;
  const clients = RELAYS().map(url => {
    const c = mqtt.connect(url, {
      clientId: "gn-" + rid(), clean: true, keepalive: 20, reconnectPeriod: 2500, connectTimeout: 9000,
      will: will ? { topic: will.topic, payload: JSON.stringify({ ...will.msg, i: rid() }), qos: 0, retain: false } : undefined
    });
    c.on("connect", () => { c.subscribe(subs, { qos: 0 }); onUp(count()); });
    c.on("close", () => onUp(count()));
    c.on("offline", () => onUp(count()));
    c.on("error", () => {});
    c.on("message", (topic, payload) => {
      let d; try { d = JSON.parse(payload.toString()); } catch (e) { return; }
      if (d && typeof d === "object" && fresh(d.i)) onMsg(topic, d);
    });
    return c;
  });
  return {
    pub(topic, obj) { const m = JSON.stringify({ ...obj, i: rid() }); let ok = false; for (const c of clients) if (c.connected) { c.publish(topic, m, { qos: 0 }); ok = true; } return ok; },
    count,
    end() { for (const c of clients) try { c.end(true); } catch (e) {} }
  };
}

/* ---------- TV side ---------- */
// handlers: onJoin(cid, hello), onMsg(cid, msg), onLeave(cid), onStatus("live"|"claiming"|"reconnecting"|"failed"),
// beat(): optional message re-sent to every phone every few seconds (keeps late or flaky phones in sync).
export async function host(game, code, h) {
  try { await loadMqtt(); } catch (e) { h.onStatus("failed"); return null; }
  const T = roomTopic(game, code), seen = new Map(); // cid -> last heard
  let stopped = false;
  h.onStatus("claiming");
  const b = bus([T + "/host"], null, (topic, d) => {
    const cid = String(d.cid || "").slice(0, 40); if (!cid) return;
    if (d.t === "bye") { if (seen.delete(cid)) h.onLeave(cid); return; }
    const was = seen.has(cid); seen.set(cid, Date.now());
    if (d.t === "hello") h.onJoin(cid, d);
    else if (d.t === "ping") { if (!was) b.pub(T + "/c/" + cid, { t: "who" }); }
    else if (was) h.onMsg(cid, d);
  }, n => { if (!stopped) h.onStatus(n ? "live" : "reconnecting"); });
  const timer = setInterval(() => {
    const now = Date.now();
    for (const [cid, t] of seen) if (now - t > GONE) { seen.delete(cid); h.onLeave(cid); }
    b.pub(T + "/all", h.beat ? h.beat() : { t: "hb" });
  }, BEAT);
  return {
    send(cid, msg) { b.pub(T + "/c/" + cid, msg); },
    broadcast(msg) { b.pub(T + "/all", msg); },
    isLive: cid => seen.has(cid),
    stop() { stopped = true; clearInterval(timer); b.end(); }
  };
}

/* ---------- Phone side ---------- */
// hello(): extra fields sent whenever the phone (re)introduces itself. handlers: onMsg(msg), onStatus("connecting"|"live"|"nohost"|"offline"|"failed")
export async function join(game, code, cid, hello, h) {
  try { await loadMqtt(); } catch (e) { h.onStatus("failed"); return null; }
  const T = roomTopic(game, code);
  let lastHost = 0, up = 0, status = "", stopped = false, started = Date.now();
  const set = s => { if (s !== status) { status = s; h.onStatus(s); } };
  const sayHello = () => b.pub(T + "/host", { t: "hello", cid, ...hello() });
  const b = bus([T + "/all", T + "/c/" + cid], { topic: T + "/host", msg: { t: "bye", cid } }, (topic, d) => {
    const fromHost = Date.now() - lastHost > GONE;
    lastHost = Date.now(); set("live");
    if (d.t === "who" || fromHost) sayHello();
    if (d.t !== "hb" && d.t !== "who") h.onMsg(d);
  }, n => {
    const was = up; up = n;
    if (n && !was) { started = Date.now(); sayHello(); }
    if (!n) set("offline");
  });
  set("connecting");
  const timer = setInterval(() => {
    if (stopped) return;
    if (!up) { set("offline"); return; }
    if (Date.now() - lastHost > GONE) { set(Date.now() - started > 9000 ? "nohost" : "connecting"); sayHello(); }
    else b.pub(T + "/host", { t: "ping", cid });
  }, 3000);
  const wake = () => { if (!document.hidden && up) sayHello(); };
  document.addEventListener("visibilitychange", wake);
  return {
    send(m) { return b.pub(T + "/host", { ...m, cid }); },
    stop() { stopped = true; clearInterval(timer); document.removeEventListener("visibilitychange", wake); try { b.pub(T + "/host", { t: "bye", cid }); } catch (e) {} setTimeout(() => b.end(), 200); }
  };
}

/* ---------- QR ---------- */
const QR_SRC = BASE + "vendor/qrcode.js";
let qrLoad = null;
export async function qrSvg(text, color = "#111") {
  if (!window.qrcode) {
    if (!qrLoad) qrLoad = new Promise((res, rej) => { const s = document.createElement("script"); s.src = QR_SRC; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
    await qrLoad;
  }
  const q = qrcode(0, "M"); q.addData(text); q.make();
  const n = q.getModuleCount(); let d = "";
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`;
  return `<svg viewBox="-2 -2 ${n + 4} ${n + 4}" shape-rendering="crispEdges" aria-hidden="true"><rect x="-2" y="-2" width="${n + 4}" height="${n + 4}" fill="#fff"/><path d="${d}" fill="${color}"/></svg>`;
}

// The link a phone opens: this page with ?join=CODE
export const joinUrl = code => location.origin + location.pathname + "?join=" + code;
export const esc = v => String(v ?? "").replace(/[&<>"']/g, m => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));
export const ls = {
  get(k) { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
  del(k) { try { localStorage.removeItem(k); } catch (e) {} }
};
