/* Raiders basketball play designer */
(function () {
  const STORE = "raiders-bball-book-v1";
  const UI_STORE = "raiders-bball-ui-v1";
  const PLAY_KEY = "raiders-bball-open";
  const G = window.BBall;
  const $ = (id) => document.getElementById(id);

  const STYLE = {
    cut: { stroke: "#122033", width: 2.7, dash: "" },
    pass: { stroke: "#c62828", width: 2.5, dash: "8 6" },
    dribble: { stroke: "#0b1f3a", width: 2.5, dash: "" },
    screen: { stroke: "#1b7a45", width: 3.4, dash: "" },
    shot: { stroke: "#d35400", width: 2.5, dash: "1.5 6" },
  };

  const state = {
    book: null,
    playId: null,
    tool: "select",
    selected: null,
    drawing: null,
    drag: null,
    listDrag: null,
    undo: [],
    redo: [],
    snap: true,
    hideDef: false,
    favOnly: false,
    kind: "all",
    query: "",
    sort: "manual",
    cloudTimer: null,
    toastTimer: null,
    samples: {},
    anim: null,
    liveTimer: null,
  };

  function clone(o) {
    return JSON.parse(JSON.stringify(o));
  }

  function uid(prefix) {
    return prefix + "-" + Math.random().toString(36).slice(2, 8);
  }

  function play() {
    const plays = state.book.plays;
    return plays.find((p) => p.id === state.playId) || plays[0];
  }

  function currentSet() {
    const sets = state.book.sets || [];
    return sets.find((s) => s.id === state.book.currentSetId) || sets[0];
  }

  function typeLabel(type) {
    if (type === "defense") return "DEF";
    if (type === "blob") return "BLOB";
    if (type === "slob") return "SLOB";
    return "SET";
  }

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
    }[c]));
  }

  function toast(msg) {
    const t = $("toast");
    if (!t) return;
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => { t.hidden = true; }, 1700);
  }

  function snapshot() {
    state.undo.push(JSON.stringify({ book: state.book, playId: state.playId }));
    if (state.undo.length > 50) state.undo.shift();
    state.redo = [];
  }

  function restore(raw) {
    const data = JSON.parse(raw);
    state.book = data.book;
    state.playId = data.playId;
    state.drawing = null;
    state.drag = null;
    dirty(false);
    render();
  }

  function undo() {
    if (!state.undo.length) return;
    state.redo.push(JSON.stringify({ book: state.book, playId: state.playId }));
    restore(state.undo.pop());
  }

  function redo() {
    if (!state.redo.length) return;
    state.undo.push(JSON.stringify({ book: state.book, playId: state.playId }));
    restore(state.redo.pop());
  }

  function readLocal() {
    try {
      const raw = localStorage.getItem(STORE);
      if (!raw) return null;
      const book = JSON.parse(raw);
      return book && Array.isArray(book.plays) ? book : null;
    } catch (e) {
      return null;
    }
  }

  function normalize(book) {
    book.version = 1;
    book.plays = Array.isArray(book.plays) ? book.plays : [];
    book.sets = Array.isArray(book.sets) && book.sets.length
      ? book.sets
      : [{ id: uid("set"), name: "Practice", playIds: [] }];
    if (!book.sets.some((s) => s.id === book.currentSetId)) book.currentSetId = book.sets[0].id;
    book.plays.forEach((p) => {
      p.players = p.players || [];
      p.lines = p.lines || [];
      p.note = p.note || "";
      p.type = p.type || "set";
      p.num = p.num || "";
      p.name = p.name || "Play";
      if (!p.ball) {
        const first = p.players.find((pl) => pl.side === "off");
        p.ball = first ? first.id : "";
      }
    });
    book.sets.forEach((s) => {
      s.playIds = (s.playIds || []).filter((id) => book.plays.some((p) => p.id === id));
    });
    return book;
  }

  function dirty(pushCloud) {
    state.book.exportedAt = Date.now();
    try { localStorage.setItem(STORE, JSON.stringify(state.book)); } catch (e) {}
    try { sessionStorage.setItem(PLAY_KEY, state.playId || ""); } catch (e) {}
    setSync(pushCloud === false ? state.syncText || "Saved on this computer" : "Saving…");
    if (pushCloud === false) return;
    clearTimeout(state.cloudTimer);
    state.cloudTimer = setTimeout(pushCloudNow, 800);
  }

  function setSync(text) {
    state.syncText = text;
    const chip = $("syncChip");
    if (!chip) return;
    chip.textContent = text;
    chip.hidden = false;
  }

  function isPhone() {
    return /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent || "");
  }

  function holdSet() {
    try { return localStorage.getItem("raiders-bball-hold") === "1"; } catch (e) { return false; }
  }

  function clearHold() {
    try { localStorage.removeItem("raiders-bball-hold"); } catch (e) {}
  }

  function tookLive() {
    try { return localStorage.getItem("raiders-bball-took-live") === "1"; } catch (e) { return false; }
  }

  function markTookLive() {
    try { localStorage.setItem("raiders-bball-took-live", "1"); } catch (e) {}
  }

  function bookBody(book) {
    if (!book) return "";
    const copy = JSON.parse(JSON.stringify(book));
    delete copy.exportedAt;
    return JSON.stringify(copy);
  }

  async function pushCloudNow() {
    const cloud = window.BBallCloud;
    if (!cloud || !cloud.canPush() || holdSet() || (!isPhone() && !tookLive())) {
      setSync(holdSet() ? "Waiting for the Galaxy" : "Saved on this computer");
      return;
    }
    const res = await cloud.push(state.book);
    setSync(res && res.ok ? "Live on every device" : "Saved on this computer — live save didn't go through");
  }

  function svgPoint(evt) {
    const svg = $("court");
    const pt = svg.createSVGPoint();
    pt.x = evt.clientX;
    pt.y = evt.clientY;
    const ctm = svg.getScreenCTM();
    if (!ctm) return { x: 0, y: 0 };
    const p = pt.matrixTransform(ctm.inverse());
    return { x: p.x, y: p.y };
  }

  function snap(pt) {
    if (!state.snap) return { x: pt.x, y: pt.y };
    const fx = (pt.x - G.PAD) / G.FT;
    const fy = (pt.y - G.PAD) / G.FT;
    return G.spot(Math.round(fx * 2) / 2, Math.round(fy * 2) / 2);
  }

  function playerById(p, id) {
    return (p.players || []).find((pl) => pl.id === id) || null;
  }

  function lineById(p, id) {
    return (p.lines || []).find((ln) => ln.id === id) || null;
  }

  function lineTip(ln) {
    const pts = ln && ln.points;
    return pts && pts.length ? pts[pts.length - 1] : null;
  }

  function latestFrom(p, fromId, type) {
    const lines = (p && p.lines) || [];
    for (let i = lines.length - 1; i >= 0; i--) {
      const ln = lines[i];
      if (ln.from !== fromId || (type && ln.type !== type) || !lineTip(ln)) continue;
      return ln;
    }
    return null;
  }

  function followPrevious(p, drawing) {
    drawing.after = null;
    if (!drawing || (drawing.type !== "pass" && drawing.type !== "shot")) return;
    const prev = latestFrom(p, drawing.from);
    if (prev) drawing.after = prev.id;
  }

  function pathStart(p, ln) {
    if (ln.after) {
      const prev = lineById(p, ln.after);
      const tip = prev && lineTip(prev);
      if (tip) return { x: tip.x, y: tip.y };
    }
    const who = playerById(p, ln.from);
    if (who) return { x: who.x, y: who.y };
    return (ln.points && ln.points[0]) || { x: 0, y: 0 };
  }

  function pathOf(p, ln) {
    return [pathStart(p, ln)].concat(ln.points || []);
  }

  function densify(pts, step) {
    if (pts.length < 2) return pts.slice();
    const out = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      const n = Math.max(1, Math.ceil(len / step));
      for (let k = 0; k < n; k++) {
        const t = k / n;
        out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
      }
    }
    out.push(pts[pts.length - 1]);
    return out;
  }

  function wavy(pts) {
    const dense = densify(pts, 5);
    const travel = [0];
    for (let i = 1; i < dense.length; i++) {
      travel.push(travel[i - 1] + Math.hypot(dense[i].x - dense[i - 1].x, dense[i].y - dense[i - 1].y));
    }
    const total = travel[travel.length - 1] || 0;
    const straighten = 36;
    const out = [];
    for (let i = 0; i < dense.length; i++) {
      const prev = dense[Math.max(0, i - 1)];
      const next = dense[Math.min(dense.length - 1, i + 1)];
      const dx = next.x - prev.x;
      const dy = next.y - prev.y;
      const len = Math.hypot(dx, dy) || 1;
      const fade = Math.max(0, Math.min(1, (total - travel[i]) / straighten));
      const off = Math.sin((travel[i] / 16) * Math.PI * 2) * 4.4 * fade;
      out.push({ x: dense[i].x + (-dy / len) * off, y: dense[i].y + (dx / len) * off });
    }
    return out;
  }

  function drawSamples(p, ln) {
    const base = pathOf(p, ln);
    if (ln.type === "dribble") return wavy(base);
    return base;
  }

  function dAttr(pts) {
    return pts.map((pt, i) => (i ? "L" : "M") + pt.x.toFixed(1) + " " + pt.y.toFixed(1)).join(" ");
  }

  function arrowPoints(tip, dirx, diry, size) {
    const len = Math.hypot(dirx, diry) || 1;
    const ux = dirx / len;
    const uy = diry / len;
    const px = -uy;
    const py = ux;
    const bx = tip.x - ux * size;
    const by = tip.y - uy * size;
    const w = size * 0.48;
    return tip.x + "," + tip.y + " " + (bx + px * w) + "," + (by + py * w) + " " + (bx - px * w) + "," + (by - py * w);
  }

  function distToSeg(p, a, b) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const l2 = dx * dx + dy * dy;
    let t = l2 ? ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2 : 0;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
  }

  function visiblePlayers(p) {
    return (p.players || []).filter((pl) => !(state.hideDef && pl.side === "def"));
  }

  function hitPlayer(pt) {
    const p = play();
    let best = null;
    let bestD = 18;
    visiblePlayers(p).forEach((pl) => {
      const d = Math.hypot(pt.x - pl.x, pt.y - pl.y);
      if (d < bestD) {
        best = pl;
        bestD = d;
      }
    });
    return best;
  }

  function hitLine(pt) {
    const p = play();
    let best = null;
    let bestD = 12;
    (p.lines || []).forEach((ln) => {
      const samples = state.samples[ln.id] || drawSamples(p, ln);
      for (let i = 1; i < samples.length; i++) {
        const d = distToSeg(pt, samples[i - 1], samples[i]);
        if (d < bestD) {
          best = ln;
          bestD = d;
        }
      }
    });
    return best;
  }

  function hitHandle(pt) {
    if (!state.selected || state.selected.kind !== "line") return null;
    const p = play();
    const ln = lineById(p, state.selected.id);
    if (!ln) return null;
    const full = pathOf(p, ln);
    for (let i = 1; i < full.length; i++) {
      if (Math.hypot(pt.x - full[i].x, pt.y - full[i].y) < 9) {
        return { id: ln.id, index: i - 1, mid: false };
      }
    }
    for (let i = 1; i < full.length; i++) {
      const m = { x: (full[i - 1].x + full[i].x) / 2, y: (full[i - 1].y + full[i].y) / 2 };
      if (Math.hypot(pt.x - m.x, pt.y - m.y) < 8) return { id: ln.id, index: i - 1, mid: true };
    }
    return null;
  }

  function ns(name) {
    return document.createElementNS("http://www.w3.org/2000/svg", name);
  }

  function poly(parent, pts, attrs) {
    const el = ns("path");
    el.setAttribute("d", dAttr(pts));
    el.setAttribute("fill", "none");
    Object.keys(attrs).forEach((k) => el.setAttribute(k, attrs[k]));
    parent.appendChild(el);
    return el;
  }

  function drawCourt(parent) {
    const c = G.courtParts();
    const floor = ns("rect");
    floor.setAttribute("x", c.origin.x);
    floor.setAttribute("y", c.origin.y);
    floor.setAttribute("width", c.width);
    floor.setAttribute("height", c.height);
    floor.setAttribute("fill", "#f7f9fb");
    floor.setAttribute("stroke", "#8ea0b3");
    floor.setAttribute("stroke-width", "2");
    parent.appendChild(floor);

    const lane = ns("rect");
    lane.setAttribute("x", c.lane.x);
    lane.setAttribute("y", c.lane.y);
    lane.setAttribute("width", c.lane.w);
    lane.setAttribute("height", c.lane.h);
    lane.setAttribute("fill", "#e7eef6");
    lane.setAttribute("stroke", "#8ea0b3");
    lane.setAttribute("stroke-width", "1.6");
    parent.appendChild(lane);

    c.blocks.forEach((b) => {
      const mark = ns("rect");
      mark.setAttribute("x", b.x);
      mark.setAttribute("y", b.y);
      mark.setAttribute("width", b.w);
      mark.setAttribute("height", b.h);
      mark.setAttribute("fill", "#d5dee8");
      mark.setAttribute("stroke", "#8ea0b3");
      mark.setAttribute("stroke-width", "1");
      parent.appendChild(mark);
    });

    poly(parent, c.three, { stroke: "#8ea0b3", "stroke-width": "1.7" });
    poly(parent, c.ftSolid, { stroke: "#8ea0b3", "stroke-width": "1.6" });
    poly(parent, c.ftDash, { stroke: "#8ea0b3", "stroke-width": "1.4", "stroke-dasharray": "5 5" });
    poly(parent, c.restricted, { stroke: "#9aa8b8", "stroke-width": "1.4" });
    poly(parent, c.halfLine, { stroke: "#8ea0b3", "stroke-width": "1.7" });
    poly(parent, c.halfCircle, { stroke: "#8ea0b3", "stroke-width": "1.6" });
    poly(parent, c.baseline, { stroke: "#122033", "stroke-width": "3.2", "stroke-linecap": "square" });
    drawHoop(parent, c);
  }

  function drawHoop(parent, c) {
    const board = ns("rect");
    board.setAttribute("x", c.board.x);
    board.setAttribute("y", c.board.y);
    board.setAttribute("width", c.board.w);
    board.setAttribute("height", c.board.h);
    board.setAttribute("fill", "#fbfbfb");
    board.setAttribute("stroke", "#111");
    board.setAttribute("stroke-width", "2.6");
    parent.appendChild(board);

    const faceY = c.board.y + c.board.h;
    const neck = ns("line");
    neck.setAttribute("x1", c.rim.x);
    neck.setAttribute("y1", faceY);
    neck.setAttribute("x2", c.rim.x);
    neck.setAttribute("y2", c.rim.y);
    neck.setAttribute("stroke", "#333");
    neck.setAttribute("stroke-width", "2.2");
    parent.appendChild(neck);

    const ring = ns("circle");
    ring.setAttribute("cx", c.rim.x);
    ring.setAttribute("cy", c.rim.y);
    ring.setAttribute("r", c.rimR);
    ring.setAttribute("fill", "rgba(255,255,255,0.55)");
    ring.setAttribute("stroke", "#e07a1f");
    ring.setAttribute("stroke-width", "3.6");
    parent.appendChild(ring);

    const r = c.rimR;
    const drop = r * 1.55;
    const net = ns("path");
    net.setAttribute("fill", "none");
    net.setAttribute("stroke", "#8d97a3");
    net.setAttribute("stroke-width", "1.3");
    net.setAttribute("d", [
      "M", c.rim.x - r * 0.72, c.rim.y + r * 0.35,
      "L", c.rim.x - r * 0.28, c.rim.y + drop,
      "M", c.rim.x, c.rim.y + r * 0.2,
      "L", c.rim.x, c.rim.y + drop + 2,
      "M", c.rim.x + r * 0.72, c.rim.y + r * 0.35,
      "L", c.rim.x + r * 0.28, c.rim.y + drop,
    ].join(" "));
    parent.appendChild(net);
  }

  function travelAim(pts, back) {
    const tip = pts[pts.length - 1];
    let acc = 0;
    for (let i = pts.length - 1; i > 0; i--) {
      acc += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
      if (acc >= back || i === 1) {
        return { tip: tip, dx: tip.x - pts[i - 1].x, dy: tip.y - pts[i - 1].y };
      }
    }
    return null;
  }

  function addArrow(parent, samples, color, size, aimPts) {
    const src = aimPts && aimPts.length >= 2 ? aimPts : samples;
    if (!src || src.length < 2) return;
    const aim = aimPts && aimPts.length >= 2 ? travelAim(aimPts, 32) : null;
    const b = aim ? aim.tip : samples[samples.length - 1];
    const dx = aim ? aim.dx : b.x - samples[samples.length - 2].x;
    const dy = aim ? aim.dy : b.y - samples[samples.length - 2].y;
    const head = ns("polygon");
    head.setAttribute("points", arrowPoints(b, dx, dy, size || 13));
    head.setAttribute("fill", color);
    parent.appendChild(head);
  }

  function addScreenBar(parent, pts, color) {
    if (pts.length < 2) return;
    const a = pts[pts.length - 2];
    const b = pts[pts.length - 1];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const w = 15;
    poly(parent, [
      { x: b.x + nx * w, y: b.y + ny * w },
      { x: b.x - nx * w, y: b.y - ny * w },
    ], { stroke: color, "stroke-width": "4", "stroke-linecap": "round" });
  }

  function stepSpot(pts) {
    if (pts.length < 2) return null;
    const a = pts[0];
    const b = pts[1];
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const d = Math.min(26, len * 0.45);
    return { x: a.x + ((b.x - a.x) / len) * d, y: a.y + ((b.y - a.y) / len) * d };
  }

  function drawAction(parent, p, ln, preview) {
    const samples = preview ? (ln.type === "dribble" ? wavy(ln._path) : ln._path) : drawSamples(p, ln);
    if (!preview) state.samples[ln.id] = samples;
    const style = STYLE[ln.type] || STYLE.cut;
    const logical = preview ? ln._path : pathOf(p, ln);
    poly(parent, ln.type === "screen" ? logical : samples, {
      stroke: style.stroke,
      "stroke-width": String(style.width),
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
      "stroke-dasharray": style.dash,
      opacity: preview && !ln._solid ? "0.55" : "1",
    });
    if (ln.type === "screen" && !ln._hideBar) addScreenBar(parent, logical, style.stroke);
    else if (ln.type === "shot") {
      const tip = samples[samples.length - 1];
      const ball = ns("circle");
      ball.setAttribute("cx", tip.x);
      ball.setAttribute("cy", tip.y);
      ball.setAttribute("r", "5.5");
      ball.setAttribute("fill", "#e07a1f");
      ball.setAttribute("stroke", "#8a3d00");
      ball.setAttribute("stroke-width", "1");
      parent.appendChild(ball);
    } else addArrow(parent, samples, style.stroke, 13, ln.type === "dribble" ? logical : null);

  }

  function drawBadge(parent, p, ln) {
    if (!ln.step) return;
    const at = stepSpot(pathOf(p, ln));
    if (!at) return;
    const badge = ns("circle");
    badge.setAttribute("cx", at.x);
    badge.setAttribute("cy", at.y);
    badge.setAttribute("r", "8");
    badge.setAttribute("fill", "#0b1f3a");
    parent.appendChild(badge);
    const text = ns("text");
    text.setAttribute("x", at.x);
    text.setAttribute("y", at.y + 3.5);
    text.setAttribute("text-anchor", "middle");
    text.setAttribute("fill", "#fff");
    text.setAttribute("font-size", "10");
    text.setAttribute("font-weight", "700");
    text.setAttribute("font-family", "Segoe UI, system-ui, sans-serif");
    text.textContent = String(ln.step);
    parent.appendChild(text);
  }

  function drawHandles(parent, p, ln) {
    const full = pathOf(p, ln);
    for (let i = 1; i < full.length; i++) {
      const mid = ns("circle");
      mid.setAttribute("cx", (full[i - 1].x + full[i].x) / 2);
      mid.setAttribute("cy", (full[i - 1].y + full[i].y) / 2);
      mid.setAttribute("r", "4.5");
      mid.setAttribute("fill", "#fff");
      mid.setAttribute("stroke", "#2f6fed");
      mid.setAttribute("stroke-width", "1.6");
      parent.appendChild(mid);
      const dot = ns("circle");
      dot.setAttribute("cx", full[i].x);
      dot.setAttribute("cy", full[i].y);
      dot.setAttribute("r", "5.5");
      dot.setAttribute("fill", "#2f6fed");
      parent.appendChild(dot);
    }
  }

  function drawPlayers(parent, p, spotOf, ballOn) {
    visiblePlayers(p).forEach((pl) => {
      const on = state.selected && state.selected.kind === "player" && state.selected.id === pl.id;
      const at = spotOf && spotOf[pl.id] ? spotOf[pl.id] : pl;
      if (pl.side === "def") {
        const arm = 11;
        const a = ns("path");
        a.setAttribute("d", "M" + (at.x - arm) + " " + (at.y - arm) + " L" + (at.x + arm) + " " + (at.y + arm) +
          " M" + (at.x + arm) + " " + (at.y - arm) + " L" + (at.x - arm) + " " + (at.y + arm));
        a.setAttribute("fill", "none");
        a.setAttribute("stroke", on ? "#cda425" : "#16355c");
        a.setAttribute("stroke-width", on ? "4" : "3");
        a.setAttribute("stroke-linecap", "round");
        parent.appendChild(a);
        return;
      }
      const circle = ns("circle");
      circle.setAttribute("cx", at.x);
      circle.setAttribute("cy", at.y);
      circle.setAttribute("r", "15");
      circle.setAttribute("fill", "#fff");
      circle.setAttribute("stroke", on ? "#cda425" : "#0b1f3a");
      circle.setAttribute("stroke-width", on ? "3.5" : "2");
      parent.appendChild(circle);
      const text = ns("text");
      text.setAttribute("x", at.x);
      text.setAttribute("y", at.y + 4);
      text.setAttribute("text-anchor", "middle");
      text.setAttribute("fill", "#0b1f3a");
      text.setAttribute("font-size", "13");
      text.setAttribute("font-weight", "800");
      text.setAttribute("font-family", "Segoe UI, system-ui, sans-serif");
      text.textContent = pl.label || "";
      parent.appendChild(text);
      const showBall = ballOn ? ballOn === pl.id : p.ball === pl.id;
      if (showBall) {
        const ball = ns("circle");
        ball.setAttribute("cx", at.x + 11);
        ball.setAttribute("cy", at.y + 10);
        ball.setAttribute("r", "5.5");
        ball.setAttribute("fill", "#e07a1f");
        ball.setAttribute("stroke", "#8a3d00");
        ball.setAttribute("stroke-width", "1");
        parent.appendChild(ball);
      }
    });
  }

  function pathLength(pts) {
    let n = 0;
    for (let i = 1; i < pts.length; i++) n += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    return n;
  }

  function pointAlong(pts, dist) {
    if (!pts.length) return { x: 0, y: 0 };
    if (pts.length === 1 || dist <= 0) return { x: pts[0].x, y: pts[0].y };
    let left = dist;
    for (let i = 1; i < pts.length; i++) {
      const seg = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
      if (left <= seg || i === pts.length - 1) {
        const t = seg ? Math.min(1, left / seg) : 1;
        return {
          x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * t,
          y: pts[i - 1].y + (pts[i].y - pts[i - 1].y) * t,
        };
      }
      left -= seg;
    }
    return { x: pts[pts.length - 1].x, y: pts[pts.length - 1].y };
  }

  function clipPath(pts, dist) {
    if (!pts.length) return [];
    const out = [{ x: pts[0].x, y: pts[0].y }];
    if (dist <= 0) return out;
    let left = dist;
    for (let i = 1; i < pts.length; i++) {
      const seg = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
      if (left <= seg) {
        const t = seg ? left / seg : 1;
        out.push({
          x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * t,
          y: pts[i - 1].y + (pts[i].y - pts[i - 1].y) * t,
        });
        return out;
      }
      out.push({ x: pts[i].x, y: pts[i].y });
      left -= seg;
    }
    return out;
  }

  function actionPath(p, ln, positions, sameStep) {
    let start = null;
    if (ln.after && !(sameStep && sameStep.has(ln.after))) {
      const prev = lineById(p, ln.after);
      const tip = prev && lineTip(prev);
      if (tip) start = { x: tip.x, y: tip.y };
    }
    if (!start) {
      const pos = positions[ln.from];
      start = pos ? { x: pos.x, y: pos.y } : { x: 0, y: 0 };
    }
    return [start].concat((ln.points || []).map((pt) => ({ x: pt.x, y: pt.y })));
  }

  function nearestOffense(p, pt, positions, max) {
    let best = null;
    let bestD = max;
    (p.players || []).forEach((pl) => {
      if (pl.side !== "off") return;
      const at = positions[pl.id] || pl;
      const d = Math.hypot(pt.x - at.x, pt.y - at.y);
      if (d < bestD) {
        best = pl;
        bestD = d;
      }
    });
    return best;
  }

  function setPlayButton(on) {
    const btn = $("btnAnimate");
    if (!btn) return;
    btn.textContent = on ? "Stop" : "Play";
    btn.classList.toggle("on", !!on);
  }

  function stopAnimation(redraw) {
    const anim = state.anim;
    if (anim && anim.raf) cancelAnimationFrame(anim.raf);
    state.anim = null;
    setPlayButton(false);
    if (redraw && state.book) render();
  }

  function commitAnimStep(p, anim, ln, path) {
    const end = path[path.length - 1];
    const moves = ln.type === "cut" || ln.type === "dribble" || ln.type === "screen";
    if (moves && ln.from) anim.positions[ln.from] = { x: end.x, y: end.y };
    if (ln.type === "dribble") anim.holder = ln.from;
    if (ln.type === "pass" || ln.type === "shot") {
      anim.holder = null;
      anim.looseBall = { x: end.x, y: end.y };
      if (ln.type === "pass") {
        const catcher = nearestOffense(p, end, anim.positions, 36);
        if (catcher && catcher.id !== ln.from) anim.holder = catcher.id;
      }
    }
  }

  function drawLooseBall(parent, pt) {
    const ball = ns("circle");
    ball.setAttribute("cx", pt.x);
    ball.setAttribute("cy", pt.y);
    ball.setAttribute("r", "5.5");
    ball.setAttribute("fill", "#e07a1f");
    ball.setAttribute("stroke", "#8a3d00");
    ball.setAttribute("stroke-width", "1");
    parent.appendChild(ball);
  }

  function stepGroups(lines) {
    const ordered = (lines || []).slice().sort((a, b) => (a.step || 0) - (b.step || 0));
    const groups = [];
    ordered.forEach((ln) => {
      const step = ln.step || 0;
      const last = groups[groups.length - 1];
      if (last && last.step === step) last.lines.push(ln);
      else groups.push({ step: step, lines: [ln] });
    });
    return groups;
  }

  function drawAnim(world, p) {
    const anim = state.anim;
    const groups = anim.groups;
    for (let g = 0; g < anim.index && g < groups.length; g++) {
      groups[g].lines.forEach((ln) => drawAction(world, p, ln, false));
    }
    const items = anim.nowItems || [];
    const active = anim.index < groups.length && items.length;
    const framePos = {};
    Object.keys(anim.positions).forEach((id) => { framePos[id] = anim.positions[id]; });
    const looses = [];
    let ballInFlight = false;
    if (active) {
      items.forEach((item) => {
        const dist = pathLength(item.path) * item.t;
        const partial = clipPath(item.path, Math.max(dist, 0.5));
        drawAction(world, p, {
          type: item.ln.type,
          _path: partial,
          _solid: true,
          _hideBar: item.ln.type === "screen" && item.t < 0.98,
          step: 0,
        }, true);
        const moves = item.ln.type === "cut" || item.ln.type === "dribble" || item.ln.type === "screen";
        if (moves && item.path.length > 1) framePos[item.ln.from] = pointAlong(item.path, dist);
        if (item.ln.type === "pass") {
          ballInFlight = true;
          looses.push(pointAlong(item.path, dist));
        }
        if (item.ln.type === "shot") ballInFlight = true;
      });
    }
    const parked = !anim.holder && anim.looseBall && !ballInFlight ? anim.looseBall : null;
    const ballOn = ballInFlight || parked ? null : anim.holder;
    drawPlayers(world, p, framePos, ballOn);
    looses.forEach((pt) => drawLooseBall(world, pt));
    if (parked) drawLooseBall(world, parked);
    for (let g = 0; g < anim.index && g < groups.length; g++) {
      groups[g].lines.forEach((ln) => drawBadge(world, p, ln));
    }
    if (anim.index < groups.length) groups[anim.index].lines.forEach((ln) => drawBadge(world, p, ln));
    const hint = $("hint");
    if (hint && anim.index < groups.length) {
      const group = groups[anim.index];
      const together = group.lines.length > 1 ? ", " + group.lines.length + " movements at once" : "";
      hint.textContent = "Sequence " + group.step + together + ". Stop returns to the diagram.";
    }
  }

  function tickAnimation(now) {
    const anim = state.anim;
    if (!anim) return;
    const p = play();
    if (!p || p.id !== anim.playId) {
      stopAnimation(true);
      return;
    }
    if (anim.waitUntil && now < anim.waitUntil) {
      anim.raf = requestAnimationFrame(tickAnimation);
      return;
    }
    anim.waitUntil = 0;
    if (anim.index >= anim.groups.length) {
      stopAnimation(true);
      return;
    }
    if (!anim.t0) anim.t0 = now;
    const group = anim.groups[anim.index];
    const sameStep = new Set(group.lines.map((ln) => ln.id));
    const items = group.lines.map((ln) => {
      const path = actionPath(p, ln, anim.positions, sameStep);
      const len = Math.max(pathLength(path), 1);
      const duration = Math.max(750, Math.min(1700, len * 4));
      return { ln: ln, path: path, t: Math.min(1, (now - anim.t0) / duration) };
    });
    anim.nowItems = items;
    renderCourt();
    if (items.some((item) => item.t < 1)) {
      anim.raf = requestAnimationFrame(tickAnimation);
      return;
    }
    items.forEach((item) => commitAnimStep(p, anim, item.ln, item.path));
    anim.index += 1;
    anim.t0 = 0;
    anim.nowItems = [];
    anim.waitUntil = now + (anim.index >= anim.groups.length ? 900 : 280);
    anim.raf = requestAnimationFrame(tickAnimation);
  }

  function startAnimation() {
    const p = play();
    if (!p) return;
    const groups = stepGroups(p.lines);
    if (!groups.length) {
      toast("This play has no numbered steps yet.");
      return;
    }
    stopAnimation(false);
    const positions = {};
    (p.players || []).forEach((pl) => { positions[pl.id] = { x: pl.x, y: pl.y }; });
    state.anim = {
      playId: p.id,
      groups: groups,
      index: 0,
      t0: 0,
      waitUntil: 0,
      positions: positions,
      holder: p.ball || null,
      looseBall: null,
      nowItems: [],
      raf: 0,
    };
    setPlayButton(true);
    state.anim.raf = requestAnimationFrame(tickAnimation);
  }

  function renderCourt() {
    const svg = $("court");
    const world = $("world");
    if (!svg || !world) return;
    const view = G.viewBox();
    svg.setAttribute("viewBox", view.x + " " + view.y + " " + view.w + " " + view.h);
    svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
    svg.style.aspectRatio = "";
    world.innerHTML = "";
    state.samples = {};
    drawCourt(world);
    const p = play();
    if (!p) return;
    if (state.anim && state.anim.playId === p.id) {
      drawAnim(world, p);
      return;
    }
    (p.lines || []).forEach((ln) => drawAction(world, p, ln, false));
    if (state.drawing && state.drawing.from) {
      const who = playerById(p, state.drawing.from);
      if (who) {
        const path = [pathStart(p, state.drawing)].concat(state.drawing.points);
        if (state.drawing.pointer) path.push(state.drawing.pointer);
        if (path.length > 1) {
          drawAction(world, p, { type: state.drawing.type, _path: path, step: 0 }, true);
        }
      }
    }
    drawPlayers(world, p);
    (p.lines || []).forEach((ln) => drawBadge(world, p, ln));
    if (state.tool === "select" && state.selected && state.selected.kind === "line") {
      const ln = lineById(p, state.selected.id);
      if (ln) drawHandles(world, p, ln);
    }
  }

  function visiblePlays() {
    const q = state.query.trim().toLowerCase();
    let list = state.book.plays.filter((p) => {
      if (state.favOnly && !p.favorite) return false;
      if (state.kind !== "all" && p.type !== state.kind) return false;
      if (!q) return true;
      return (p.name + " " + p.num + " " + p.note).toLowerCase().indexOf(q) !== -1;
    });
    if (state.sort === "name") {
      list = list.slice().sort((a, b) => (a.name || "").localeCompare(b.name || ""));
    }
    return list;
  }

  function renderList() {
    const host = $("playList");
    host.innerHTML = "";
    const list = visiblePlays();
    $("playCount").textContent = String(state.book.plays.length);
    list.forEach((p) => {
      const item = document.createElement("div");
      item.className = "play-item" + (p.id === state.playId ? " active" : "");
      item.dataset.id = p.id;
      const grip = document.createElement("span");
      grip.className = "drag-side";
      grip.innerHTML = '<i class="grip"></i>';
      grip.addEventListener("pointerdown", (e) => trackListDrag(e, p.id));
      const n = document.createElement("span");
      n.className = "n " + (p.type || "set");
      n.textContent = p.num || "";
      const meta = document.createElement("span");
      meta.className = "meta";
      const kind = document.createElement("b");
      kind.textContent = typeLabel(p.type);
      meta.appendChild(kind);
      meta.appendChild(document.createTextNode(p.name || ""));
      const fav = document.createElement("button");
      fav.type = "button";
      fav.className = "fav-btn" + (p.favorite ? " on" : "");
      fav.textContent = p.favorite ? "★" : "☆";
      fav.addEventListener("click", (e) => {
        e.stopPropagation();
        snapshot();
        p.favorite = !p.favorite;
        dirty();
        render();
      });
      item.appendChild(grip);
      item.appendChild(n);
      item.appendChild(meta);
      item.appendChild(fav);
      item.addEventListener("click", () => {
        if (state.skipOpen) return;
        openPlay(p.id);
      });
      host.appendChild(item);
    });
    if (!list.length) {
      const empty = document.createElement("p");
      empty.className = "set-empty";
      empty.textContent = "No plays in this filter.";
      host.appendChild(empty);
    }
  }

  function renderSet() {
    const set = currentSet();
    const sel = $("setSelect");
    sel.innerHTML = "";
    state.book.sets.forEach((s) => {
      const opt = document.createElement("option");
      opt.value = s.id;
      opt.textContent = s.name || "List";
      if (s.id === set.id) opt.selected = true;
      sel.appendChild(opt);
    });
    if (document.activeElement !== $("setName")) $("setName").value = set.name || "";
    const host = $("setList");
    host.innerHTML = "";
    const ids = set.playIds || [];
    if (!ids.length) {
      const empty = document.createElement("p");
      empty.className = "set-empty";
      empty.textContent = "Empty. Open a play and choose Add, or drop one here.";
      host.appendChild(empty);
    }
    ids.forEach((id, index) => {
      const p = state.book.plays.find((x) => x.id === id);
      if (!p) return;
      const row = document.createElement("div");
      row.className = "set-item" + (p.id === state.playId ? " active" : "");
      const label = document.createElement("button");
      label.type = "button";
      label.className = "set-open";
      label.textContent = (index + 1) + ".  " + (p.name || "Play");
      label.addEventListener("click", () => openPlay(p.id));
      const rm = document.createElement("button");
      rm.type = "button";
      rm.className = "rm";
      rm.textContent = "×";
      rm.addEventListener("click", () => {
        snapshot();
        set.playIds = set.playIds.filter((x) => x !== id);
        dirty();
        render();
      });
      row.appendChild(label);
      row.appendChild(rm);
      host.appendChild(row);
    });
    const pos = ids.indexOf(state.playId);
    $("setPos").textContent = ids.length ? ((pos >= 0 ? pos + 1 : "–") + " / " + ids.length) : "Empty";
  }

  function setField(id, value) {
    const el = $(id);
    if (!el || document.activeElement === el) return;
    if (el.value !== value) el.value = value;
  }

  function renderMeta() {
    const p = play();
    if (!p) return;
    setField("numInput", p.num || "");
    setField("nameInput", p.name || "");
    setField("notes", p.note || "");
    const type = $("typeSelect");
    if (type && document.activeElement !== type) type.value = p.type || "set";
    $("printNum").textContent = p.num || "";
    $("printTitle").textContent = p.name || "";
    $("printTitle2").textContent = p.name || "";
    const badge = typeLabel(p.type);
    $("printType").textContent = badge;
    $("printType2").textContent = badge;
    $("printType").className = "badge " + (p.type || "set");
    $("printType2").className = "badge " + (p.type || "set");
    const note = $("printNote");
    note.textContent = p.note || "";
    note.hidden = !p.note;
    document.querySelectorAll("[data-tool]").forEach((btn) => {
      btn.classList.toggle("on", btn.getAttribute("data-tool") === state.tool);
    });
    document.body.classList.toggle("drawing", !!state.drawing);
    const hint = $("hint");
    const hints = {
      select: "Drag a player. Click a line, then drag a blue dot. The hollow dot adds a bend.",
      cut: "Click a player, click the path, then Enter.",
      pass: "Click the passer. The line starts where that player's last cut or dribble ended. Click the catch, then Enter.",
      dribble: "Click the ball handler, click the path, then Enter.",
      screen: "Click the screener, click each bend, then Enter. The last point is the screen.",
      shot: "Click the shooter. The line starts where that player’s last line ended, then click the shot.",
      ball: "Click the player who has the ball.",
    };
    const seq = $("seqRow");
    if (seq) {
      const chosen = state.selected && state.selected.kind === "line"
        ? (p.lines || []).find((ln) => ln.id === state.selected.id)
        : null;
      seq.querySelectorAll("button").forEach((btn) => {
        const n = Number(btn.getAttribute("data-seq"));
        btn.classList.toggle("on", !!(chosen && chosen.step === n));
        btn.disabled = !chosen;
      });
    }
    hint.textContent = state.anim
      ? "Playing each sequence. Lines with the same number move together."
      : state.drawing
      ? "Click to add a bend. Enter or right-click finishes. Esc cancels."
      : (hints[state.tool] || "");
  }

  function render() {
    if (!state.book || !state.book.plays.length) return;
    if (!play()) state.playId = state.book.plays[0].id;
    renderList();
    renderSet();
    renderMeta();
    renderCourt();
  }

  function openPlay(id) {
    stopAnimation(false);
    state.playId = id;
    state.selected = null;
    state.drawing = null;
    try { sessionStorage.setItem(PLAY_KEY, id); } catch (e) {}
    render();
  }

  function nextStep(p) {
    const steps = (p.lines || []).map((ln) => ln.step || 0);
    return (steps.length ? Math.max.apply(null, steps) : 0) + 1;
  }

  function setLineStep(n) {
    const p = play();
    if (!p || !state.selected || state.selected.kind !== "line") return;
    const ln = (p.lines || []).find((line) => line.id === state.selected.id);
    if (!ln || ln.step === n) return;
    snapshot();
    ln.step = n;
    dirty();
    render();
  }

  function finishDraw() {
    const d = state.drawing;
    const p = play();
    if (!d || !d.from || !d.points.length || !p) return;
    snapshot();
    const line = {
      id: uid("ln"),
      type: d.type,
      from: d.from,
      points: d.points.map((pt) => ({ x: pt.x, y: pt.y })),
      step: nextStep(p),
    };
    if (d.after) line.after = d.after;
    p.lines.push(line);
    if (d.type === "dribble" || d.type === "shot" || d.type === "pass") p.ball = d.from;
    state.selected = { kind: "line", id: p.lines[p.lines.length - 1].id };
    state.drawing = null;
    dirty();
    render();
  }

  function cancelDraw() {
    state.drawing = null;
    render();
  }

  function onPointerDown(e) {
    if (e.button === 2) return;
    if (state.anim) stopAnimation(true);
    const raw = svgPoint(e);
    const p = play();
    if (!p) return;
    try { $("court").setPointerCapture(e.pointerId); } catch (err) {}

    if (state.tool === "select") {
      const handle = hitHandle(raw);
      if (handle) {
        state.drag = { kind: "handle", id: handle.id, index: handle.index, mid: handle.mid, moved: false };
        state.selected = { kind: "line", id: handle.id };
        return;
      }
      const pl = hitPlayer(raw);
      if (pl) {
        state.selected = { kind: "player", id: pl.id };
        state.drag = { kind: "player", id: pl.id, dx: pl.x - raw.x, dy: pl.y - raw.y, moved: false };
        render();
        return;
      }
      const ln = hitLine(raw);
      state.selected = ln ? { kind: "line", id: ln.id } : null;
      render();
      return;
    }

    if (state.tool === "ball") {
      const pl = hitPlayer(raw);
      if (pl && pl.side === "off") {
        snapshot();
        p.ball = pl.id;
        state.tool = "select";
        state.selected = { kind: "player", id: pl.id };
        dirty();
        render();
      }
      return;
    }

    const pl = hitPlayer(raw);
    if (!state.drawing) {
      if (!pl || pl.side !== "off") {
        toast("Click an offensive player");
        return;
      }
      state.drawing = { type: state.tool, from: pl.id, points: [], pointer: null, after: null };
      followPrevious(p, state.drawing);
      state.selected = { kind: "player", id: pl.id };
      render();
      return;
    }

    if (pl && pl.side === "off" && !state.drawing.points.length && pl.id !== state.drawing.from) {
      state.drawing.from = pl.id;
      followPrevious(p, state.drawing);
      render();
      return;
    }
    const point = snap(raw);
    const who = playerById(p, state.drawing.from);
    if (who && !state.drawing.points.length && Math.hypot(point.x - who.x, point.y - who.y) < 18) return;
    const last = state.drawing.points[state.drawing.points.length - 1];
    if (last && Math.hypot(point.x - last.x, point.y - last.y) < 8) {
      finishDraw();
      return;
    }
    state.drawing.points.push(point);
    if (state.drawing.type === "shot") finishDraw();
    else render();
  }

  function onPointerMove(e) {
    const raw = svgPoint(e);
    if (state.drag) {
      const p = play();
      if (state.drag.kind === "player") {
        const pl = playerById(p, state.drag.id);
        if (!pl) return;
        if (!state.drag.moved) {
          snapshot();
          state.drag.moved = true;
        }
        const next = snap({ x: raw.x + state.drag.dx, y: raw.y + state.drag.dy });
        pl.x = next.x;
        pl.y = next.y;
        renderCourt();
      } else if (state.drag.kind === "handle") {
        const ln = lineById(p, state.drag.id);
        if (!ln) return;
        if (!state.drag.moved) {
          snapshot();
          state.drag.moved = true;
          if (state.drag.mid) {
            ln.points.splice(state.drag.index, 0, { x: raw.x, y: raw.y });
            state.drag.mid = false;
          }
        }
        const next = snap(raw);
        if (ln.points[state.drag.index]) {
          ln.points[state.drag.index].x = next.x;
          ln.points[state.drag.index].y = next.y;
        }
        renderCourt();
      }
      return;
    }
    if (state.listDrag) {
      moveListDrag(e);
      return;
    }
    if (state.drawing && state.drawing.from) {
      state.drawing.pointer = snap(raw);
      renderCourt();
    }
  }

  function trackListDrag(e, id) {
    if (state.sort !== "manual") {
      toast("Switch sort to drag order");
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    const row = e.currentTarget.parentElement;
    state.listDrag = { id: id, row: row, moved: false, overSet: false, x: e.clientX, y: e.clientY };
    row.classList.add("dragging");
    function move(ev) {
      const drag = state.listDrag;
      if (!drag) return;
      if (!drag.moved && Math.hypot(ev.clientX - drag.x, ev.clientY - drag.y) < 5) return;
      moveListDrag(ev);
    }
    function up() {
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerup", up);
      finishListDrag();
    }
    document.addEventListener("pointermove", move);
    document.addEventListener("pointerup", up);
  }

  function onPointerUp() {
    if (state.drag) {
      if (state.drag.moved) dirty();
      state.drag = null;
      render();
    }
  }

  function deleteSelected() {
    const p = play();
    if (!p || !state.selected) return;
    snapshot();
    if (state.selected.kind === "player") {
      const id = state.selected.id;
      p.players = p.players.filter((pl) => pl.id !== id);
      p.lines = p.lines.filter((ln) => ln.from !== id);
      if (p.ball === id) {
        const next = p.players.find((pl) => pl.side === "off");
        p.ball = next ? next.id : "";
      }
    } else if (state.selected.kind === "line") {
      p.lines = p.lines.filter((ln) => ln.id !== state.selected.id);
    }
    state.selected = null;
    dirty();
    render();
  }

  function flipPlay() {
    const p = play();
    if (!p) return;
    snapshot();
    const left = G.PAD;
    const right = G.PAD + G.COURT_W;
    const mirror = (x) => left + right - x;
    p.players.forEach((pl) => { pl.x = mirror(pl.x); });
    p.lines.forEach((ln) => ln.points.forEach((pt) => { pt.x = mirror(pt.x); }));
    dirty();
    render();
  }

  function uniqueName(base) {
    const names = new Set(state.book.plays.map((p) => p.name));
    if (!names.has(base)) return base;
    let i = 2;
    while (names.has(base + " " + i)) i += 1;
    return base + " " + i;
  }

  function newPlay() {
    const shellId = $("shellSelect").value;
    const shell = G.SHELLS.find((s) => s.id === shellId) || G.SHELLS[0];
    snapshot();
    const p = {
      id: uid("play"),
      num: String(state.book.plays.length + 1),
      name: uniqueName(shell.name),
      type: shell.type,
      favorite: false,
      ball: "1",
      players: G.shellPlayers(shell.id),
      lines: [],
      note: "",
    };
    state.book.plays.push(p);
    state.playId = p.id;
    state.selected = null;
    state.kind = "all";
    state.query = "";
    $("playSearch").value = "";
    dirty();
    render();
    $("nameInput").focus();
    $("nameInput").select();
  }

  function duplicatePlay() {
    const p = play();
    if (!p) return;
    snapshot();
    const copy = clone(p);
    copy.id = uid("play");
    copy.name = uniqueName(p.name);
    copy.num = String(state.book.plays.length + 1);
    copy.favorite = false;
    const index = state.book.plays.findIndex((x) => x.id === p.id);
    state.book.plays.splice(index + 1, 0, copy);
    state.playId = copy.id;
    dirty();
    render();
  }

  function deletePlay() {
    if (state.book.plays.length < 2) {
      toast("Keep at least one play");
      return;
    }
    const p = play();
    if (!window.confirm('Delete "' + (p.name || "this play") + '"?')) return;
    snapshot();
    const index = state.book.plays.findIndex((x) => x.id === p.id);
    state.book.plays.splice(index, 1);
    state.book.sets.forEach((s) => {
      s.playIds = s.playIds.filter((id) => id !== p.id);
    });
    const next = state.book.plays[Math.max(0, index - 1)];
    state.playId = next.id;
    dirty();
    render();
  }

  function addPlayer(side) {
    const p = play();
    if (!p) return;
    snapshot();
    if (side === "off") {
      const nums = p.players.filter((pl) => pl.side === "off").map((pl) => parseInt(pl.label, 10) || 0);
      const n = (nums.length ? Math.max.apply(null, nums) : 0) + 1;
      const at = G.spot(25, 34);
      p.players.push({ id: uid("p"), label: String(n), side: "off", x: at.x, y: at.y });
    } else {
      const at = G.spot(25, 26);
      p.players.push({ id: uid("d"), label: "X", side: "def", x: at.x, y: at.y });
    }
    state.selected = { kind: "player", id: p.players[p.players.length - 1].id };
    dirty();
    render();
  }

  function addToSet(playId) {
    const set = currentSet();
    const id = playId || (play() && play().id);
    if (!set || !id) return;
    if (set.playIds.indexOf(id) !== -1) {
      toast("Already in this list");
      return;
    }
    snapshot();
    set.playIds.push(id);
    dirty();
    render();
  }

  function stepSet(dir) {
    const set = currentSet();
    const ids = (set && set.playIds) || [];
    if (!ids.length) return;
    let index = ids.indexOf(state.playId);
    if (index < 0) index = dir > 0 ? -1 : 0;
    const next = ids[(index + dir + ids.length) % ids.length];
    openPlay(next);
  }

  function moveListDrag(e) {
    const drag = state.listDrag;
    if (!drag) return;
    drag.moved = true;
    const host = $("playList");
    const setHost = $("setList");
    const rows = Array.from(host.querySelectorAll(".play-item"));
    rows.forEach((row) => row.classList.remove("drop-before", "drop-after"));
    setHost.classList.remove("drop-ready");
    const setBox = setHost.getBoundingClientRect();
    if (e.clientY >= setBox.top && e.clientY <= setBox.bottom && e.clientX >= setBox.left && e.clientX <= setBox.right) {
      setHost.classList.add("drop-ready");
      drag.overSet = true;
      drag.beforeId = null;
      return;
    }
    drag.overSet = false;
    let beforeId = null;
    let after = true;
    rows.forEach((row) => {
      const box = row.getBoundingClientRect();
      const mid = box.top + box.height / 2;
      if (e.clientY < mid && beforeId == null) beforeId = row.dataset.id;
    });
    if (beforeId == null && rows.length) after = true;
    drag.beforeId = beforeId;
    drag.after = after;
    const mark = beforeId ? host.querySelector('.play-item[data-id="' + beforeId + '"]') : rows[rows.length - 1];
    if (mark && mark.dataset.id !== drag.id) mark.classList.add(beforeId ? "drop-before" : "drop-after");
  }

  function finishListDrag() {
    const drag = state.listDrag;
    state.listDrag = null;
    if (!drag) return;
    drag.row.classList.remove("dragging");
    $("setList").classList.remove("drop-ready");
    document.querySelectorAll(".drop-before, .drop-after").forEach((el) => {
      el.classList.remove("drop-before", "drop-after");
    });
    if (!drag.moved) return;
    state.skipOpen = true;
    setTimeout(() => { state.skipOpen = false; }, 0);
    if (drag.overSet) {
      addToSet(drag.id);
      return;
    }
    const plays = state.book.plays;
    const from = plays.findIndex((p) => p.id === drag.id);
    if (from < 0) return;
    if (drag.beforeId === drag.id) return;
    snapshot();
    const [item] = plays.splice(from, 1);
    let to = drag.beforeId ? plays.findIndex((p) => p.id === drag.beforeId) : plays.length;
    if (to < 0) to = plays.length;
    plays.splice(to, 0, item);
    dirty();
    render();
  }

  function sheetSvg(p) {
    const wrap = document.createElement("div");
    const svg = ns("svg");
    const view = G.viewBox();
    svg.setAttribute("viewBox", view.x + " " + view.y + " " + view.w + " " + view.h);
    svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
    svg.style.aspectRatio = String(view.w / view.h);
    svg.setAttribute("class", "court-svg");
    const world = ns("g");
    const prevHide = state.hideDef;
    const prevSamples = state.samples;
    state.samples = {};
    drawCourt(world);
    (p.lines || []).forEach((ln) => drawAction(world, p, ln, false));
    const selected = state.selected;
    state.selected = null;
    drawPlayers(world, p);
    (p.lines || []).forEach((ln) => drawBadge(world, p, ln));
    state.selected = selected;
    state.hideDef = prevHide;
    state.samples = prevSamples;
    svg.appendChild(world);
    wrap.appendChild(svg);
    return svg;
  }

  function printPlays(plays) {
    const host = $("printBook");
    host.innerHTML = "";
    plays.forEach((p) => {
      const page = document.createElement("section");
      page.className = "print-page";
      page.innerHTML =
        '<header class="sheet-head">' +
          '<div class="num">' + esc(p.num) + "</div>" +
          '<div class="titles"><strong>' + esc(p.name) + "</strong>" +
          '<em>Raiders Basketball</em></div>' +
          '<span class="badge ' + esc(p.type) + '">' + esc(typeLabel(p.type)) + "</span>" +
        "</header>" +
        '<div class="sheet-body print-court"></div>' +
        (p.note ? '<p class="print-note">' + esc(p.note) + "</p>" : "") +
        '<footer class="sheet-foot"><div class="titles"><strong>' + esc(p.name) + "</strong>" +
          "<em>Raiders Basketball</em></div>" +
          '<span class="badge ' + esc(p.type) + '">' + esc(typeLabel(p.type)) + "</span></footer>";
      page.querySelector(".print-court").appendChild(sheetSvg(p));
      host.appendChild(page);
    });
    document.body.classList.add("print-book");
    const done = () => {
      document.body.classList.remove("print-book");
      window.removeEventListener("afterprint", done);
    };
    window.addEventListener("afterprint", done);
    window.print();
  }

  function exportBook() {
    const blob = new Blob([JSON.stringify(state.book, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "raiders-basketball-playbook.json";
    a.click();
    URL.revokeObjectURL(a.href);
  }

  function importBook(file) {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const book = JSON.parse(String(reader.result || ""));
        if (!book || !Array.isArray(book.plays) || !book.plays.length) throw new Error("empty");
        snapshot();
        state.book = normalize(book);
        state.playId = state.book.plays[0].id;
        dirty();
        render();
        toast("Playbook imported");
      } catch (e) {
        toast("That file isn't a playbook");
      }
    };
    reader.readAsText(file);
  }

  function resetBook() {
    if (!window.confirm("Replace this book with Horns, Ball screen, and 2-3 Zone?")) return;
    snapshot();
    state.book = normalize(G.starterBook());
    state.playId = state.book.plays[0].id;
    dirty();
    render();
  }

  function loadUi() {
    try {
      const ui = JSON.parse(localStorage.getItem(UI_STORE) || "{}");
      if (ui.side) document.documentElement.style.setProperty("--side-w", ui.side);
      if (ui.tool) document.documentElement.style.setProperty("--tool-w", ui.tool);
      if (typeof ui.snap === "boolean") state.snap = ui.snap;
      if (typeof ui.hideDef === "boolean") state.hideDef = ui.hideDef;
    } catch (e) {}
    $("snapOn").checked = state.snap;
    $("hideDef").checked = state.hideDef;
  }

  function saveUi() {
    const side = getComputedStyle(document.documentElement).getPropertyValue("--side-w").trim();
    const tool = getComputedStyle(document.documentElement).getPropertyValue("--tool-w").trim();
    try {
      localStorage.setItem(UI_STORE, JSON.stringify({
        side: side, tool: tool, snap: state.snap, hideDef: state.hideDef,
      }));
    } catch (e) {}
  }

  function wireResize(id, cssVar, min, max, deflt, dir) {
    const el = $(id);
    el.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      const startX = e.clientX;
      const cur = parseInt(getComputedStyle(document.documentElement).getPropertyValue(cssVar), 10) || deflt;
      el.classList.add("dragging");
      el.setPointerCapture(e.pointerId);
      function move(ev) {
        const dx = (ev.clientX - startX) * dir;
        const w = Math.max(min, Math.min(max, cur + dx));
        document.documentElement.style.setProperty(cssVar, w + "px");
      }
      function up() {
        el.classList.remove("dragging");
        el.removeEventListener("pointermove", move);
        el.removeEventListener("pointerup", up);
        saveUi();
      }
      el.addEventListener("pointermove", move);
      el.addEventListener("pointerup", up);
    });
    el.addEventListener("dblclick", () => {
      document.documentElement.style.setProperty(cssVar, deflt + "px");
      saveUi();
    });
  }

  function onKey(e) {
    const tag = (e.target && e.target.tagName) || "";
    const typing = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
    if (e.key === "Escape") {
      if (state.anim) {
        stopAnimation(true);
        return;
      }
      if (state.drawing) cancelDraw();
      else {
        state.selected = null;
        render();
      }
      return;
    }
    if ((e.key === "Enter") && !typing) {
      e.preventDefault();
      if (state.drawing && state.drawing.points.length) finishDraw();
      else if (state.drawing && state.drawing.type === "shot") {
        const rim = G.courtParts().rim;
        state.drawing.points.push({ x: rim.x, y: rim.y });
        finishDraw();
      }
      return;
    }
    if ((e.key === "Delete" || e.key === "Backspace") && !typing) {
      e.preventDefault();
      deleteSelected();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
      e.preventDefault();
      if (e.shiftKey) redo();
      else undo();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
      e.preventDefault();
      redo();
      return;
    }
    if (typing) return;
    if (/^[1-5]$/.test(e.key) && state.selected && state.selected.kind === "line") {
      e.preventDefault();
      setLineStep(Number(e.key));
      return;
    }
    const key = e.key.toLowerCase();
    const tools = { v: "select", c: "cut", p: "pass", d: "dribble", s: "screen", t: "shot", b: "ball" };
    if (tools[key]) {
      state.tool = tools[key];
      if (key !== "v") state.drawing = null;
      render();
    } else if (key === "f") {
      flipPlay();
    }
  }

  function fillShells() {
    const sel = $("shellSelect");
    G.SHELLS.forEach((s) => {
      const opt = document.createElement("option");
      opt.value = s.id;
      opt.textContent = s.name;
      sel.appendChild(opt);
    });
  }

  function wire() {
    fillShells();
    loadUi();
    $("court").addEventListener("pointerdown", onPointerDown);
    $("court").addEventListener("pointermove", onPointerMove);
    $("court").addEventListener("pointerup", onPointerUp);
    $("court").addEventListener("pointercancel", onPointerUp);
    $("court").addEventListener("contextmenu", (e) => {
      if (!state.drawing) return;
      e.preventDefault();
      if (state.drawing.points.length) finishDraw();
      else cancelDraw();
    });
    document.addEventListener("keydown", onKey);
    document.querySelectorAll("[data-tool]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.tool = btn.getAttribute("data-tool");
        state.drawing = null;
        render();
      });
    });
    $("btnEnter").addEventListener("click", () => {
      if (state.drawing && state.drawing.points.length) finishDraw();
    });
    $("btnTouchDone").addEventListener("click", () => {
      if (state.drawing && state.drawing.points.length) finishDraw();
    });
    $("btnTouchCancel").addEventListener("click", cancelDraw);
    $("btnDelete").addEventListener("click", deleteSelected);
    $("btnUndo").addEventListener("click", undo);
    $("btnRedo").addEventListener("click", redo);
    $("btnFlip").addEventListener("click", flipPlay);
    $("btnNew").addEventListener("click", newPlay);
    $("btnDup").addEventListener("click", duplicatePlay);
    $("btnDelPlay").addEventListener("click", deletePlay);
    $("btnAddOff").addEventListener("click", () => addPlayer("off"));
    $("btnAddDef").addEventListener("click", () => addPlayer("def"));
    $("btnPrint").addEventListener("click", () => window.print());
    $("btnPrintAll").addEventListener("click", () => printPlays(state.book.plays));
    $("btnPrintSet").addEventListener("click", () => {
      const set = currentSet();
      const plays = (set.playIds || []).map((id) => state.book.plays.find((p) => p.id === id)).filter(Boolean);
      if (!plays.length) { toast("This list is empty"); return; }
      printPlays(plays);
    });
    $("btnExport").addEventListener("click", exportBook);
    $("btnImport").addEventListener("click", () => $("fileImport").click());
    $("fileImport").addEventListener("change", () => {
      const file = $("fileImport").files && $("fileImport").files[0];
      $("fileImport").value = "";
      if (file) importBook(file);
    });
    $("btnReset").addEventListener("click", resetBook);
    $("btnAddToSet").addEventListener("click", () => addToSet());
    $("btnNewSet").addEventListener("click", () => {
      snapshot();
      const set = { id: uid("set"), name: "Practice list", playIds: [] };
      state.book.sets.push(set);
      state.book.currentSetId = set.id;
      dirty();
      render();
      $("setName").focus();
      $("setName").select();
    });
    $("btnClearSet").addEventListener("click", () => {
      const set = currentSet();
      if (!set || !set.playIds.length) return;
      snapshot();
      set.playIds = [];
      dirty();
      render();
    });
    $("btnAnimate").addEventListener("click", () => {
      if (state.anim) stopAnimation(true);
      else startAnimation();
    });
    $("seqRow").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-seq]");
      if (!btn) return;
      setLineStep(Number(btn.getAttribute("data-seq")));
    });
    $("btnSetPrev").addEventListener("click", () => stepSet(-1));
    $("btnSetNext").addEventListener("click", () => stepSet(1));
    $("setSelect").addEventListener("change", () => {
      state.book.currentSetId = $("setSelect").value;
      dirty();
      render();
    });
    $("setName").addEventListener("input", () => {
      const set = currentSet();
      set.name = $("setName").value;
      dirty();
      renderSet();
    });
    window.addEventListener("beforeprint", () => {
      if (document.body.classList.contains("print-book")) return;
      state.selected = null;
      state.drawing = null;
      if (state.book) renderCourt();
    });
    $("nameInput").addEventListener("input", () => {
      play().name = $("nameInput").value;
      dirty();
      renderList();
      renderMeta();
    });
    $("numInput").addEventListener("input", () => {
      play().num = $("numInput").value;
      dirty();
      renderList();
      renderMeta();
    });
    $("typeSelect").addEventListener("change", () => {
      snapshot();
      play().type = $("typeSelect").value;
      dirty();
      render();
    });
    $("notes").addEventListener("input", () => {
      play().note = $("notes").value;
      dirty();
      $("printNote").textContent = play().note;
      $("printNote").hidden = !play().note;
    });
    $("snapOn").addEventListener("change", () => {
      state.snap = $("snapOn").checked;
      saveUi();
    });
    $("hideDef").addEventListener("change", () => {
      state.hideDef = $("hideDef").checked;
      saveUi();
      renderCourt();
    });
    $("btnFavOnly").addEventListener("click", () => {
      state.favOnly = !state.favOnly;
      $("btnFavOnly").classList.toggle("on", state.favOnly);
      $("btnFavOnly").setAttribute("aria-pressed", state.favOnly ? "true" : "false");
      renderList();
    });
    $("playSearch").addEventListener("input", () => {
      state.query = $("playSearch").value;
      renderList();
    });
    $("kindFilter").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-kind]");
      if (!btn) return;
      state.kind = btn.getAttribute("data-kind");
      $("kindFilter").querySelectorAll("button").forEach((b) => b.classList.toggle("on", b === btn));
      renderList();
    });
    $("playSort").addEventListener("change", () => {
      state.sort = $("playSort").value;
      renderList();
    });
    wireResize("resizeSidebar", "--side-w", 180, 420, 250, 1);
    wireResize("resizeTools", "--tool-w", 180, 380, 236, -1);
    window.addEventListener("beforeunload", () => {
      if (holdSet()) return;
      if (window.BBallCloud && window.BBallCloud.canPush() && (isPhone() || tookLive())) window.BBallCloud.push(state.book);
    });
  }

  async function boot() {
    wire();
    const local = readLocal();
    state.book = normalize(clone(local || G.starterBook()));
    let openId = "";
    try { openId = sessionStorage.getItem(PLAY_KEY) || ""; } catch (e) {}
    state.playId = state.book.plays.some((p) => p.id === openId) ? openId : state.book.plays[0].id;
    setSync(holdSet() ? "Waiting for the Galaxy" : (window.BBallCloud && window.BBallCloud.canPush() ? "Live" : "Saved on this computer"));
    render();
    await refreshLive();
    startLive();
  }

  function applyRemote(remote) {
    if (!remote || !Array.isArray(remote.plays) || !remote.plays.length) return false;
    if (state.drawing || state.drag || state.anim) return false;
    if ((remote.exportedAt || 0) <= (state.book.exportedAt || 0)) return false;
    const openId = state.playId;
    state.book = normalize(remote);
    state.playId = state.book.plays.some((p) => p.id === openId) ? openId : state.book.plays[0].id;
    state.undo = [];
    state.redo = [];
    try { localStorage.setItem(STORE, JSON.stringify(state.book)); } catch (e) {}
    setSync("Opened the live book");
    render();
    return true;
  }

  function applyRemoteForce(remote) {
    if (!remote || !Array.isArray(remote.plays) || !remote.plays.length) return false;
    if (state.drawing || state.drag || state.anim) return false;
    const openId = state.playId;
    state.book = normalize(remote);
    state.playId = state.book.plays.some((p) => p.id === openId) ? openId : state.book.plays[0].id;
    state.undo = [];
    state.redo = [];
    try { localStorage.setItem(STORE, JSON.stringify(state.book)); } catch (e) {}
    setSync("Opened the live book");
    render();
    return true;
  }

  async function refreshLive() {
    const cloud = window.BBallCloud;
    if (!cloud || state.drawing || state.drag || state.anim) return;
    const before = state.undo.length + ":" + (state.book.exportedAt || 0);
    let remote = null;
    try { remote = await cloud.pull(); } catch (e) {}
    const still = state.undo.length + ":" + (state.book.exportedAt || 0);
    if (still !== before) return;
    const remoteAt = (remote && remote.exportedAt) || 0;
    const different = !remote || bookBody(remote) !== bookBody(state.book);
    if (holdSet()) {
      if (different && remoteAt > 0 && applyRemoteForce(remote)) {
        clearHold();
        markTookLive();
      } else {
        setSync("Waiting for the Galaxy");
      }
      return;
    }
    if (applyRemote(remote)) return;
    if (different && cloud.canPush()) {
      if ((state.book.exportedAt || 0) <= remoteAt) state.book.exportedAt = Date.now();
      try { localStorage.setItem(STORE, JSON.stringify(state.book)); } catch (e) {}
      setSync("Sending this phone's book…");
      const res = await cloud.push(state.book);
      if (res && res.ok) {
        markTookLive();
        setSync("Live on every device");
      } else {
        setSync("This phone couldn't send the book");
      }
    }
  }

  function startLive() {
    if (state.liveTimer) return;
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") refreshLive();
    });
    state.liveTimer = setInterval(() => {
      if (document.visibilityState === "visible") refreshLive();
    }, 12000);
  }

  function start() {
    const ready = window.BBallCloud ? window.BBallCloud.unlock() : Promise.resolve(true);
    ready.then(boot);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
