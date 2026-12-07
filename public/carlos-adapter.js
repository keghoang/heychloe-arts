// Presets, stencil setup, shapes and icons copied from Carlos_5; shape default decoupled from player state.
const BRUSHES = {
  ballpoint: { name: 'Ballpoint', tip: 0, size_min: 1, size_max: 12, size_dyn: 'auto', opacity_min: 1, opacity_max: 1, opacity_dyn: 'auto', hardness: 0.65, spacing: 60, var_size: 0, var_opacity: 0, var_position: 0, var_angle: 0, smoothing: 0.25, beautify: 0.35 },
  brush: { name: 'Brush', tip: 4, size_min: 20, size_max: 40, size_dyn: 'auto', opacity_min: 0.1, opacity_max: 1, opacity_dyn: 'auto', hardness: 0.8, spacing: 30, var_size: 0.2, var_opacity: 0, var_position: 0, var_angle: 0.03, smoothing: 0.28, beautify: 0.3, grain: 0 },
  eraser: { name: 'Eraser', tip: 0, size_min: 4, size_max: 30, size_dyn: 'auto', opacity_min: 1, opacity_max: 1, opacity_dyn: 'constant', hardness: 0.85, spacing: 40, var_size: 0, var_opacity: 0, var_position: 0, var_angle: 0, smoothing: 0.2, beautify: 0 },
  shape: { name: 'Shape', tip: 0, size_min: 6, size_max: 6, size_dyn: 'constant', opacity_min: 1, opacity_max: 1, opacity_dyn: 'constant', hardness: 0.65, spacing: 60, var_size: 0, var_opacity: 0, var_position: 0, var_angle: 0, smoothing: 0, beautify: 0 },
};
const SIZE_REF = 12; // toolbar size that equals a 1.0x brush
const SHAPE_TOOLS = new Set(['arrow', 'rect', 'ellipse']);

(function loadStencils() {
  const st = BRUSH_STENCIL_SPRAY;
  const bin = atob(st.b64);
  const data = new Float32Array(bin.length);
  for (let i = 0; i < bin.length; i++) data[i] = bin.charCodeAt(i) / 255;
  BRUSH_STENCILS[4] = { w: st.w, h: st.h, data };
})();

const hexToRgb = (hex) => { const n = parseInt(hex.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const r2 = (v) => Math.round(v * 100) / 100;
const r4 = (v) => Math.round(v * 10000) / 10000;


function shapePoints(tool, a, b, ps, k = 1) {
  const pts = [];
  const add = (x, y) => pts.push([r2(x), r2(y), 0.5, pts.length * 8]);
  if (tool === 'rect') {
    add(a[0], a[1]); add(b[0], a[1]); add(b[0], b[1]); add(a[0], b[1]); add(a[0], a[1]);
  } else if (tool === 'ellipse') {
    const cx = (a[0] + b[0]) / 2, cy = (a[1] + b[1]) / 2, rx = Math.abs(b[0] - a[0]) / 2, ry = Math.abs(b[1] - a[1]) / 2;
    const n = Math.max(24, Math.min(160, Math.round((rx + ry) / (3 * ps))));
    for (let i = 0; i <= n; i++) { const t = (i / n) * Math.PI * 2 - Math.PI / 2; add(cx + rx * Math.cos(t), cy + ry * Math.sin(t)); }
  } else {
    const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const head = Math.min(len * 0.4, (14 + 8 * k) * ps);
    const hx = (d) => b[0] - head * Math.cos(ang + d), hy = (d) => b[1] - head * Math.sin(ang + d);
    add(a[0], a[1]); add(b[0], b[1]); add(hx(0.5), hy(0.5)); add(b[0], b[1]); add(hx(-0.5), hy(-0.5));
  }
  return pts;
}

const ICONS = {
  folder: '<path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.7-.9l-.8-1.2A2 2 0 0 0 7.9 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/>',
  back: '<path d="m15 18-6-6 6-6"/>',
  up: '<path d="M12 19V5M5 12l7-7 7 7"/>',
  film: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M7 3v18M17 3v18M3 7.5h4M3 12h18M3 16.5h4M17 7.5h4M17 16.5h4"/>',
  layers: '<path d="m12 2 10 5-10 5L2 7l10-5Z"/><path d="m2 17 10 5 10-5"/><path d="m2 12 10 5 10-5"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21"/>',
  shot: '<rect x="2" y="6" width="14" height="12" rx="2"/><path d="m16 10 6-3v10l-6-3"/>',
  pen: '<path d="M5 19l2.5-7.5L17 3l4 4-8.5 9.5L5 19z"/><path d="M5 19l3-3"/>',
  brush: '<path d="M20 4c-4 1-9 5.5-11 9l2 2c3.5-2 8-7 9-11z"/><path d="M9 13c-2.2.3-3.5 1.7-4 5 2.6-.2 4.4-1 5.8-3.2"/>',
  eraser: '<path d="M8 18l-4-4 8.5-8.5a2 2 0 012.8 0l4.2 4.2a2 2 0 010 2.8L14 18H8z"/><path d="M5 20h14"/>',
  laser: '<circle cx="12" cy="12" r="3.2"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1"/>',
  redo: '<path d="M21 7v6h-6"/><path d="M3 17a9 9 0 0 1 9-9 9 9 0 0 1 6 2.3l3 2.7"/>',
  arrow: '<path d="M5 19 19 5M9 5h10v10"/>',
  rect: '<rect x="4" y="5" width="16" height="14" rx="1"/>',
  ellipse: '<ellipse cx="12" cy="12" rx="9" ry="7"/>',
  undo: '<path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13"/>',
  fit: '<path d="M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3"/>',
  play: '<path d="M7 4.5v15l12.5-7.5Z" fill="currentColor"/>',
  pause: '<path d="M7 4.5h3.5v15H7zM13.5 4.5H17v15h-3.5z" fill="currentColor" stroke="none"/>',
  prev: '<path d="M6 5v14"/><path d="M18 5v14l-9-7Z" fill="currentColor"/>',
  next: '<path d="M18 5v14"/><path d="M6 5v14l9-7Z" fill="currentColor"/>',
  loop: '<path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/>',
  sound: '<path d="M11 5 6 9H2v6h4l5 4V5Z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14"/>',
  mute: '<path d="M11 5 6 9H2v6h4l5 4V5Z"/><path d="m22 9-6 6M16 9l6 6"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  refresh: '<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>',
  reply: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2Z"/>',
  copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  panels: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18M15 3v18"/>',
  help: '<circle cx="12" cy="12" r="10"/><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3M12 17h.01"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  sketch: '<path d="M3 17c3-6 5 2 8-3s4-8 6-6 1 6 4 7"/>',
  chevron: '<path d="m6 9 6 6 6-6"/>',
  replyTo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
  dots: '<circle cx="5" cy="12" r="1.4" fill="currentColor"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/><circle cx="19" cy="12" r="1.4" fill="currentColor"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2m-9 0 1 14h8l1-14"/>',
  send: '<path d="M22 2 11 13"/><path d="m22 2-7 20-4-9-9-4 20-7Z"/>',
  prevMark: '<path d="M5 4v16"/><path d="M19 12H9"/><path d="m13 7-5 5 5 5"/>',
  nextMark: '<path d="M19 4v16"/><path d="M5 12h10"/><path d="m11 7 5 5-5 5"/>',
  inPt: '<path d="M11 4H7v16h4"/><path d="M14 12h5"/>',
  outPt: '<path d="M13 4h4v16h-4"/><path d="M5 12h5"/>',
  gauge: '<path d="M12 14l4-4"/><path d="M3.3 17.5a9.5 9.5 0 1 1 17.4 0"/>',
  cut: '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M20 4 8.1 15.9M14.5 14.5 20 20M8.1 8.1 12 12"/>',
  paste: '<rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  eyeOff: '<path d="M9.9 4.2A10 10 0 0 1 12 4c6.5 0 10 8 10 8a17 17 0 0 1-2.2 3.2M6.6 6.6A17 17 0 0 0 2 12s3.5 8 10 8a9.7 9.7 0 0 0 5.4-1.6"/><path d="M14.1 14.1a3 3 0 1 1-4.2-4.2"/><path d="m2 2 20 20"/>',
  ghost: '<path d="M9 10h.01M15 10h.01"/><path d="M12 2a8 8 0 0 0-8 8v12l3-3 2.5 2.5L12 19l2.5 2.5L17 19l3 3V10a8 8 0 0 0-8-8z"/>',
  guides: '<path d="M6 2v14a2 2 0 0 0 2 2h14"/><path d="M18 22V8a2 2 0 0 0-2-2H2"/>',
  flip: '<path d="M12 3v18"/><path d="M8 7 3 17h5z"/><path d="m16 7 5 10h-5z" fill="currentColor"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  maximize: '<path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>',
  minimize: '<path d="M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
};
window.CarlosInk={BrushEngine,BRUSHES,SHAPE_TOOLS,SIZE_REF,shapePoints,hexToRgb,r2,r4,ICONS};
