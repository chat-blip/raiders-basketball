/* Raiders basketball — half-court geometry and starter book */
(function (root) {
  const FT = 10;
  const PAD = 46;
  const COURT_W = 50 * FT;
  const COURT_H = 47 * FT;
  const RIM_Y = 1.55;
  const THREE_Y = 5.25;
  const VIEW_X0 = -2.8;
  const VIEW_Y0 = -1.7;
  const VIEW_X1 = 52.8;
  const VIEW_Y1 = 37;

  function spot(fx, fy) {
    return {
      x: Math.round((PAD + fx * FT) * 10) / 10,
      y: Math.round((PAD + fy * FT) * 10) / 10,
    };
  }

  function feetOf(p) {
    return { x: (p.x - PAD) / FT, y: (p.y - PAD) / FT };
  }

  function player(id, label, side, fx, fy) {
    const p = spot(fx, fy);
    return { id: id, label: label, side: side, x: p.x, y: p.y };
  }

  function way(fx, fy) {
    return spot(fx, fy);
  }

  function arcPx(fx, fy, rFeet, a0, a1, n) {
    const c = spot(fx, fy);
    const r = rFeet * FT;
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const t = a0 + (a1 - a0) * (i / n);
      pts.push({
        x: Math.round((c.x + Math.cos(t) * r) * 10) / 10,
        y: Math.round((c.y + Math.sin(t) * r) * 10) / 10,
      });
    }
    return pts;
  }

  function manDef(off) {
    const rimX = 25;
    const rimY = RIM_Y;
    return off.map(function (p, i) {
      const f = feetOf(p);
      const dx = rimX - f.x;
      const dy = rimY - f.y;
      const len = Math.hypot(dx, dy) || 1;
      const dist = 3.6;
      return player("d" + (i + 1), "X", "def", f.x + (dx / len) * dist, f.y + (dy / len) * dist);
    });
  }

  function offense(rows) {
    return rows.map(function (r) {
      return player(r[0], r[1], r[2], r[3], r[4]);
    });
  }

  const OFF = {
    horns: [
      ["1", "1", "off", 25, 28],
      ["2", "2", "off", 45.5, 3.2],
      ["3", "3", "off", 4.5, 3.2],
      ["4", "4", "off", 19, 19],
      ["5", "5", "off", 31, 19],
    ],
    five: [
      ["1", "1", "off", 25, 32],
      ["2", "2", "off", 40, 20],
      ["3", "3", "off", 10, 20],
      ["4", "4", "off", 44, 5],
      ["5", "5", "off", 6, 5],
    ],
    four: [
      ["1", "1", "off", 25, 31],
      ["2", "2", "off", 40, 18],
      ["3", "3", "off", 10, 20],
      ["4", "4", "off", 6, 5],
      ["5", "5", "off", 31, 8],
    ],
    box: [
      ["1", "1", "off", 25, 28],
      ["2", "2", "off", 31, 19],
      ["3", "3", "off", 19, 19],
      ["4", "4", "off", 31, 7],
      ["5", "5", "off", 19, 7],
    ],
    shell: [
      ["1", "1", "off", 25, 33],
      ["2", "2", "off", 40, 21],
      ["3", "3", "off", 10, 21],
      ["4", "4", "off", 34, 7],
      ["5", "5", "off", 16, 7],
    ],
    blob: [
      ["1", "1", "off", 25, -1.4],
      ["2", "2", "off", 38, 18],
      ["3", "3", "off", 33, 14],
      ["4", "4", "off", 31, 9],
      ["5", "5", "off", 31, 5],
    ],
    slob: [
      ["1", "1", "off", 51.5, 28],
      ["2", "2", "off", 40, 22],
      ["3", "3", "off", 34, 16],
      ["4", "4", "off", 28, 12],
      ["5", "5", "off", 19, 19],
    ],
    wing: [
      ["1", "1", "off", 39.5, 20],
      ["2", "2", "off", 46, 3.2],
      ["3", "3", "off", 8, 18],
      ["4", "4", "off", 18, 30],
      ["5", "5", "off", 33, 12],
    ],
  };

  const ZONE = {
    zone23: [
      ["d1", "X", "def", 18, 24],
      ["d2", "X", "def", 32, 24],
      ["d3", "X", "def", 13, 9],
      ["d4", "X", "def", 25, 14],
      ["d5", "X", "def", 37, 9],
    ],
    zone32: [
      ["d1", "X", "def", 25, 28],
      ["d2", "X", "def", 14, 19],
      ["d3", "X", "def", 36, 19],
      ["d4", "X", "def", 19, 8],
      ["d5", "X", "def", 31, 8],
    ],
    zone131: [
      ["d1", "X", "def", 25, 30],
      ["d2", "X", "def", 14, 18],
      ["d3", "X", "def", 36, 18],
      ["d4", "X", "def", 25, 16],
      ["d5", "X", "def", 25, 6.5],
    ],
  };

  function shellPlayers(id) {
    if (id === "zone23" || id === "zone32" || id === "zone131") {
      return offense(OFF.shell).concat(offense(ZONE[id]));
    }
    const rows = OFF[id] || OFF.five;
    const off = offense(rows);
    return off.concat(manDef(off));
  }

  function viewBox() {
    const a = spot(VIEW_X0, VIEW_Y0);
    const b = spot(VIEW_X1, VIEW_Y1);
    return {
      x: a.x,
      y: a.y,
      w: Math.round((b.x - a.x) * 10) / 10,
      h: Math.round((b.y - a.y) * 10) / 10,
    };
  }

  function courtParts() {
    const r = 19.75;
    const rimY = RIM_Y;
    const threeY = THREE_Y;
    const dx = Math.sqrt(r * r - threeY * threeY);
    const aL = Math.atan2(-threeY, -dx);
    const aR = Math.atan2(-threeY, dx);
    return {
      width: COURT_W,
      height: COURT_H,
      origin: spot(0, 0),
      lane: Object.assign(spot(19, 0), { w: 12 * FT, h: 19 * FT }),
      ft: spot(25, 19),
      rim: spot(25, rimY),
      rimR: 0.75 * FT,
      backboard: [spot(22, 4), spot(28, 4)],
      blocks: [19, 31].map(function (x) {
        const p = spot(x, 7);
        return { x: p.x - 5, y: p.y - 7, w: 10, h: 14 };
      }),
      three: arcPx(25, threeY, r, aL, aR - Math.PI * 2, 56),
      ftSolid: arcPx(25, 19, 6, 0, Math.PI, 28),
      ftDash: arcPx(25, 19, 6, Math.PI, Math.PI * 2, 28),
      restricted: arcPx(25, rimY, 4, 0, Math.PI, 20),
      baseline: [spot(0, 0), spot(50, 0)],
      board: Object.assign(spot(22, 0.05), { w: 6 * FT, h: 0.75 * FT }),
      halfCircle: arcPx(25, 47, 6, Math.PI, Math.PI * 2, 28),
      halfLine: [spot(0, 47), spot(50, 47)],
    };
  }

  const SHELLS = [
    { id: "horns", name: "Horns", type: "set" },
    { id: "five", name: "5-out", type: "set" },
    { id: "four", name: "4-out 1-in", type: "set" },
    { id: "box", name: "Box", type: "set" },
    { id: "zone23", name: "2-3 zone", type: "defense" },
    { id: "zone32", name: "3-2 zone", type: "defense" },
    { id: "zone131", name: "1-3-1 zone", type: "defense" },
    { id: "blob", name: "Baseline inbound", type: "blob" },
    { id: "slob", name: "Sideline inbound", type: "slob" },
  ];

  function line(id, type, from, pts, step) {
    return {
      id: id,
      type: type,
      from: from,
      points: pts.map(function (p) { return way(p[0], p[1]); }),
      step: step,
    };
  }

  function starterBook() {
    const horns = {
      id: "play-horns",
      num: "1",
      name: "Horns",
      type: "set",
      favorite: true,
      ball: "1",
      players: shellPlayers("horns"),
      lines: [
        line("ln-horns-1", "screen", "4", [[22.6, 26.2]], 1),
        line("ln-horns-2", "dribble", "1", [[30.5, 25.2], [37.5, 18]], 2),
        line("ln-horns-3", "cut", "5", [[27, 8]], 3),
      ],
      note: "4 screens for 1. 1 comes off to the right. 5 dives.",
    };
    const screen = {
      id: "play-screen",
      num: "2",
      name: "Ball screen",
      type: "set",
      favorite: true,
      ball: "1",
      players: shellPlayers("wing"),
      lines: [
        line("ln-screen-1", "screen", "5", [[36.2, 18.6]], 1),
        line("ln-screen-2", "dribble", "1", [[42.2, 15.2], [33, 11]], 2),
        line("ln-screen-3", "cut", "5", [[26.5, 6.5]], 3),
      ],
      note: "5 screens and rolls. 1 turns the corner.",
    };
    const zone = {
      id: "play-23",
      num: "3",
      name: "2-3 Zone",
      type: "defense",
      favorite: false,
      ball: "1",
      players: shellPlayers("zone23"),
      lines: [],
      note: "Two up, three across the bottom. Drag the X's where you want the coverage.",
    };
    return {
      version: 1,
      exportedAt: 0,
      currentSetId: "set-install",
      plays: [horns, screen, zone],
      sets: [
        {
          id: "set-install",
          name: "Install",
          playIds: ["play-horns", "play-screen", "play-23"],
        },
      ],
    };
  }

  root.BBall = {
    FT: FT,
    PAD: PAD,
    COURT_W: COURT_W,
    COURT_H: COURT_H,
    viewBox: viewBox,
    spot: spot,
    feetOf: feetOf,
    courtParts: courtParts,
    SHELLS: SHELLS,
    shellPlayers: shellPlayers,
    starterBook: starterBook,
  };
})(typeof window !== "undefined" ? window : globalThis);
