// A tiny hand-drawn diagram kit: rough.js shapes + Excalidraw's Virgil font on an SVG.
// Each diagram page calls draw(k => { ... }) and is screenshotted by render.sh.
(function () {
  const NS = "http://www.w3.org/2000/svg";
  const INK = "#1e1e1e";
  const W = 1024;
  const H = 560;

  function setup() {
    const svg = document.getElementById("d");
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    const rc = rough.svg(svg);
    let seed = 7;
    const opt = (o = {}) => ({ roughness: 1.1, bowing: 1, stroke: INK, strokeWidth: 1.6, seed: seed++, ...o });
    const add = (n) => (svg.appendChild(n), n);

    const k = {
      W,
      H,
      INK,
      text(x, y, str, o = {}) {
        const lines = String(str).split("\n");
        const size = o.size ?? 20;
        const lh = o.lh ?? size * 1.25;
        const t = document.createElementNS(NS, "text");
        t.setAttribute("x", x);
        t.setAttribute("y", y - ((lines.length - 1) * lh) / 2);
        t.setAttribute("font-family", "Virgil");
        t.setAttribute("font-size", size);
        t.setAttribute("fill", o.color ?? INK);
        t.setAttribute("text-anchor", o.anchor ?? "middle");
        t.setAttribute("dominant-baseline", "middle");
        lines.forEach((line, i) => {
          const s = document.createElementNS(NS, "tspan");
          s.setAttribute("x", x);
          if (i) s.setAttribute("dy", lh);
          s.textContent = line;
          t.appendChild(s);
        });
        return add(t);
      },
      box(x, y, w, h, label, o = {}) {
        add(rc.path(roundRect(x, y, w, h, o.r ?? 12), opt(o)));
        if (label) k.text(x + w / 2, y + h / 2, label, { size: o.size ?? 18 });
      },
      // A pile of cards, like the stacked page servers in the Neon diagram.
      stack(x, y, w, h, label, o = {}) {
        k.box(x + 16, y - 16, w, h, "", { fill: "#fff", fillStyle: "solid", ...o });
        k.box(x + 8, y - 8, w, h, "", { fill: "#fff", fillStyle: "solid", ...o });
        k.box(x, y, w, h, label, { fill: "#fff", fillStyle: "solid", ...o });
      },
      line(x1, y1, x2, y2, o = {}) {
        add(rc.line(x1, y1, x2, y2, opt(o)));
      },
      arrow(x1, y1, x2, y2, o = {}) {
        if (o.curve) {
          const [cx, cy] = o.curve;
          add(rc.path(`M${x1} ${y1} Q${cx} ${cy} ${x2} ${y2}`, opt(o)));
          head(cx, cy, x2, y2);
        } else {
          k.line(x1, y1, x2, y2, o);
          head(x1, y1, x2, y2);
        }
        if (o.label) k.text(o.lx ?? (x1 + x2) / 2 + 12, o.ly ?? (y1 + y2) / 2, o.label, { size: o.size ?? 16, anchor: o.anchor ?? "start" });
      },
      person(x, y, label, o = {}) {
        const s = o.s ?? 1;
        add(rc.circle(x, y, 22 * s, opt()));
        k.line(x, y + 11 * s, x, y + 50 * s);
        k.line(x - 20 * s, y + 26 * s, x + 20 * s, y + 26 * s);
        k.line(x, y + 50 * s, x - 15 * s, y + 78 * s);
        k.line(x, y + 50 * s, x + 15 * s, y + 78 * s);
        if (label) k.text(o.lx ?? x + 30 * s, o.ly ?? y + 12 * s, label, { size: 18, anchor: o.anchor ?? "start" });
      },
      cloud(cx, cy, w, h) {
        const pts = [];
        const n = 14;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2;
          pts.push([cx + Math.cos(a) * w / 2, cy + Math.sin(a) * h / 2]);
        }
        let d = `M${pts[0][0]} ${pts[0][1]}`;
        for (let i = 0; i < n; i++) {
          const [ax, ay] = pts[i];
          const [bx, by] = pts[(i + 1) % n];
          const mx = (ax + bx) / 2, my = (ay + by) / 2;
          const ox = mx - cx, oy = my - cy;
          const len = Math.hypot(ox, oy);
          d += ` Q${mx + (ox / len) * 26} ${my + (oy / len) * 26} ${bx} ${by}`;
        }
        add(rc.path(d, opt()));
      },
      zigzag(x, y1, y2) {
        let d = `M${x} ${y1}`;
        let side = 1;
        for (let y = y1 + 22; y <= y2; y += 22, side = -side) d += ` L${x + side * 10} ${y}`;
        add(rc.path(d, opt({ roughness: 0.6 })));
      },
      clock(cx, cy, r) {
        add(rc.circle(cx, cy, r * 2, opt()));
        k.line(cx, cy, cx, cy - r * 0.6);
        k.line(cx, cy, cx + r * 0.45, cy + r * 0.2);
      },
      // Hermione's beaded bag: holds everything, and gets heavier with every token.
      bag(cx, cy, s = 1) {
        const w = 120 * s, h = 110 * s;
        const top = cy - h / 2;
        add(rc.path(
          `M${cx - w * 0.32} ${top + 18 * s} C${cx - w * 0.75} ${top + h * 0.45} ${cx - w * 0.62} ${top + h} ${cx} ${top + h}` +
          ` C${cx + w * 0.62} ${top + h} ${cx + w * 0.75} ${top + h * 0.45} ${cx + w * 0.32} ${top + 18 * s}`,
          opt({ fill: "#e9e4f5", fillStyle: "hachure", hachureGap: 7 })));
        add(rc.path(`M${cx - w * 0.36} ${top + 14 * s} Q${cx} ${top + 30 * s} ${cx + w * 0.36} ${top + 14 * s}`, opt()));
        add(rc.path(`M${cx - w * 0.22} ${top + 16 * s} C${cx - w * 0.3} ${top - 30 * s} ${cx + w * 0.3} ${top - 30 * s} ${cx + w * 0.22} ${top + 16 * s}`, opt()));
        for (let i = 0; i < 9; i++) {
          const t = i / 8;
          add(rc.circle(cx - w * 0.38 + t * w * 0.76, top + h * 0.55 + Math.sin(t * Math.PI) * 14 * s, 7 * s, opt({ roughness: 0.4, fill: INK, fillStyle: "solid" })));
        }
      },
      // A polaroid: Leonard's note to himself.
      polaroid(x, y, w, h, caption, o = {}) {
        add(rc.rectangle(x, y, w, h, opt({ fill: "#fff", fillStyle: "solid", ...o })));
        add(rc.rectangle(x + 6, y + 6, w - 12, h * 0.58, opt({ fill: "#cfcfcf", fillStyle: "hachure", hachureGap: 5, strokeWidth: 1 })));
        if (caption) k.text(x + w / 2, y + h * 0.82, caption, { size: o.size ?? 13 });
      },
      pin(x, y) {
        add(rc.circle(x, y, 9, opt({ roughness: 0.3, fill: "#e03131", fillStyle: "solid", stroke: "#a51111" })));
      },
      cross(x1, y1, x2, y2) {
        k.line(x1, y1, x2, y2, { stroke: "#e03131", strokeWidth: 2 });
        k.line(x1, y2, x2, y1, { stroke: "#e03131", strokeWidth: 2 });
      },
    };

    function head(x1, y1, x2, y2) {
      const a = Math.atan2(y2 - y1, x2 - x1);
      const L = 14;
      for (const d of [-0.45, 0.45]) k.line(x2, y2, x2 - L * Math.cos(a + d), y2 - L * Math.sin(a + d), { roughness: 0.6 });
    }
    return k;
  }

  function roundRect(x, y, w, h, r) {
    return `M${x + r} ${y} H${x + w - r} Q${x + w} ${y} ${x + w} ${y + r} V${y + h - r} Q${x + w} ${y + h} ${x + w - r} ${y + h} H${x + r} Q${x} ${y + h} ${x} ${y + h - r} V${y + r} Q${x} ${y} ${x + r} ${y} Z`;
  }

  window.draw = async (fn) => {
    await document.fonts.load('20px "Virgil"');
    fn(setup());
    document.body.dataset.ready = "1";
  };
})();
