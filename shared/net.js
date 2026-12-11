// Game Night networking. The TV page hosts a room; phones join it with a 4-letter code.
// Uses PeerJS (WebRTC) and its free public signaling server: no accounts, no backend.
// Data flows phone <-> TV directly once connected, so phones should be on the same Wi-Fi.

const BASE = new URL(".", import.meta.url).href;
const PEER_SRC = BASE + "vendor/peerjs.min.js";
const LET = "BCDFGHJKLMNPQRSTVWXZ";

let loading = null;
function loadPeer() {
  if (window.Peer) return Promise.resolve();
  if (!loading) loading = new Promise((res, rej) => {
    const s = document.createElement("script");
    s.src = PEER_SRC; s.onload = res; s.onerror = () => { loading = null; rej(new Error("Could not load PeerJS")); };
    document.head.appendChild(s);
  });
  return loading;
}

export const newCode = () => Array.from({ length: 4 }, () => LET[Math.floor(Math.random() * LET.length)]).join("");
export const validCode = c => new RegExp(`^[${LET}]{4}$`).test(c || "");
const roomId = (game, code) => `jdv-gamenight-${game}-${code}`.toLowerCase();

// A stable id for this phone, so a reconnect is the same player.
export function clientId() {
  let id = null;
  try { id = localStorage.getItem("gnClient"); } catch (e) {}
  if (!id) {
    id = Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
    try { localStorage.setItem("gnClient", id); } catch (e) {}
  }
  return id;
}

// window.GN_PEER can point at a self-hosted PeerServer ({host, port, path, secure}) for testing.
const OPTS = { debug: 0, ...(window.GN_PEER || {}), config: { iceServers: [
  { urls: "stun:stun.l.google.com:19302" },
  { urls: "stun:stun1.l.google.com:19302" },
  { urls: "stun:global.stun.twilio.com:3478" }
] } };

/* ---------- TV side ---------- */
// handlers: onJoin(cid, hello), onMsg(cid, msg), onLeave(cid), onStatus("live"|"claiming"|"reconnecting"|"taken"|"failed")
export async function host(game, code, h) {
  const conns = new Map(); // peerjs conn id -> {conn, cid}
  let peer = null, stopped = false, tries = 0;
  try { await loadPeer(); } catch (e) { h.onStatus("failed"); return null; }

  const live = cid => [...conns.values()].some(x => x.cid === cid && x.conn.open);
  function open() {
    if (stopped) return;
    peer = new Peer(roomId(game, code), OPTS);
    peer.on("open", () => { tries = 0; h.onStatus("live"); });
    peer.on("connection", c => {
      const key = c.connectionId;
      conns.set(key, { conn: c, cid: null });
      c.on("data", d => {
        if (!d || typeof d !== "object") return;
        const e = conns.get(key); if (!e) return;
        if (d.t === "hello") {
          e.cid = String(d.cid || "").slice(0, 40);
          if (e.cid) h.onJoin(e.cid, d);
        } else if (e.cid) h.onMsg(e.cid, d);
      });
      const gone = () => {
        const e = conns.get(key); conns.delete(key);
        if (e && e.cid && !live(e.cid)) h.onLeave(e.cid);
      };
      c.on("close", gone); c.on("error", gone);
    });
    peer.on("disconnected", () => {
      if (stopped) return;
      h.onStatus("reconnecting");
      setTimeout(() => { try { if (!stopped && peer.disconnected && !peer.destroyed) peer.reconnect(); } catch (e) {} }, 1500);
    });
    peer.on("error", err => {
      if (stopped) return;
      if (err.type === "unavailable-id") {
        // After a refresh the server can hold the old registration for a bit; keep trying.
        h.onStatus("claiming"); try { peer.destroy(); } catch (e) {}
        if (++tries < 40) setTimeout(open, 2500); else h.onStatus("taken");
      } else if (["network", "server-error", "socket-error", "socket-closed"].includes(err.type)) {
        h.onStatus("reconnecting");
        setTimeout(() => {
          if (stopped) return;
          if (peer.destroyed) open(); else if (peer.disconnected) { try { peer.reconnect(); } catch (e) {} }
        }, 2500);
      }
    });
  }
  open();
  return {
    send(cid, msg) { for (const e of conns.values()) if (e.cid === cid && e.conn.open) try { e.conn.send(msg); } catch (x) {} },
    broadcast(msg) { for (const e of conns.values()) if (e.cid && e.conn.open) try { e.conn.send(msg); } catch (x) {} },
    isLive: live,
    stop() { stopped = true; try { peer && peer.destroy(); } catch (e) {} }
  };
}

/* ---------- Phone side ---------- */
// hello(): extra fields sent on every (re)connect. handlers: onMsg(msg), onStatus("connecting"|"live"|"nohost"|"offline"|"failed")
export async function join(game, code, cid, hello, h) {
  let peer = null, conn = null, stopped = false, timer = null;
  try { await loadPeer(); } catch (e) { h.onStatus("failed"); return null; }
  const target = roomId(game, code);

  function retry(ms) {
    clearTimeout(timer);
    timer = setTimeout(() => { if (!stopped && !(conn && conn.open)) start(); }, ms);
  }
  function start() {
    if (stopped) return;
    if (!peer || peer.destroyed) {
      peer = new Peer(OPTS);
      peer.on("open", dial);
      peer.on("error", err => {
        if (stopped) return;
        if (err.type === "peer-unavailable") { h.onStatus("nohost"); retry(3000); }
        else if (["network", "server-error", "socket-error", "socket-closed", "browser-incompatible"].includes(err.type)) {
          h.onStatus("offline"); try { peer.destroy(); } catch (e) {} peer = null; retry(3000);
        }
      });
      peer.on("disconnected", () => { if (!stopped) try { peer.reconnect(); } catch (e) {} });
    } else if (peer.open) dial();
    else if (peer.disconnected) { try { peer.reconnect(); } catch (e) {} retry(3000); }
  }
  function dial() {
    if (stopped || (conn && conn.open)) return;
    h.onStatus("connecting");
    const c = peer.connect(target, { reliable: true, serialization: "json" });
    conn = c;
    let opened = false;
    const to = setTimeout(() => { if (!opened) { try { c.close(); } catch (e) {} if (conn === c) conn = null; retry(500); } }, 9000);
    c.on("open", () => {
      opened = true; clearTimeout(to); h.onStatus("live");
      try { c.send({ t: "hello", cid, ...hello() }); } catch (e) {}
    });
    c.on("data", d => { if (d && typeof d === "object") h.onMsg(d); });
    const closed = () => { clearTimeout(to); if (conn === c) { conn = null; if (!stopped) { h.onStatus("offline"); retry(1500); } } };
    c.on("close", closed); c.on("error", closed);
  }
  start();
  const wake = () => { if (!document.hidden && !(conn && conn.open)) retry(50); };
  document.addEventListener("visibilitychange", wake);
  addEventListener("online", wake);
  return {
    send(m) { if (conn && conn.open) { try { conn.send(m); return true; } catch (e) {} } return false; },
    stop() { stopped = true; clearTimeout(timer); document.removeEventListener("visibilitychange", wake); try { peer && peer.destroy(); } catch (e) {} }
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
