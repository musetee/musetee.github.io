/* Living scientific physics figures for musetee.org.
 * Pure vanilla JS + Canvas2D, zero dependencies, real analytic physics.
 * Respects prefers-color-scheme, prefers-reduced-motion, and off-screen pause.
 */
(function () {
  'use strict';

  const root = document.getElementById('problems');
  const canvas = document.getElementById('research-canvas');
  if (!root || !canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const captionEl = document.getElementById('fig-caption');
  const eqEl = document.getElementById('fig-eq');
  const panelEl = document.getElementById('fig-panel');
  const pauseBtn = document.getElementById('fig-pause');
  const tabBtns = Array.from(root.querySelectorAll('[data-fig]'));

  const SCENES = [
    {
      id: 'ct',
      caption: 'Mid-plane fan-beam rays of a wide-cone CT gantry sweeping an analytic cranial phantom while tracing its exact sinogram p(β, α).',
      eq: 'p(β, α) = ∫ μ(x(l)) dl',
    },
    {
      id: 'mri',
      caption: 'Golden-angle radial k-space acquisition (111.25°) coupled with Bloch relaxation curves for multicontrast MRI reconstruction.',
      eq: 'S = ρ (1 − e^(−TR/T1)) e^(−TE/T2)',
    },
    {
      id: 'registration',
      caption: 'Diffeomorphic deformation mesh φ(x) aligning moving anatomy while live Jacobian analysis flags local folding risk.',
      eq: 'φ(x) = x + u(x),   det J_φ > 0',
    },
    {
      id: 'synthesis',
      caption: 'One synthetic anatomy mapped through explicit CT, T1, and T2 physics priors to guide faithful multimodal synthesis.',
      eq: 'I(x) = f_θ(P_phys(a(x)), z_t)',
    },
  ];

  // ---------- Theme & runtime state ----------
  const darkMql = window.matchMedia('(prefers-color-scheme: dark)');
  const reducedMql = window.matchMedia('(prefers-reduced-motion: reduce)');

  function getPalette() {
    if (darkMql.matches) {
      return {
        dark: true,
        bg: '#141715',
        card: '#191c1a',
        ink: '#eaece6',
        muted: '#9ba69c',
        line: '#333c35',
        grid: 'rgba(234,236,230,0.075)',
        accent: '#a9cfbf',
        accentSoft: 'rgba(169,207,191,0.16)',
        accentMid: 'rgba(169,207,191,0.48)',
        warm: '#e39a6d',
        warmSoft: 'rgba(227,154,109,0.22)',
        slate: '#8ba8b8',
        organFill: ['#252d27', '#2f453b', '#3a574a', '#4a6b5c', '#5d7e6f', '#7fa694', '#a9cfbf'],
      };
    }
    return {
      dark: false,
      bg: '#f4f2ec',
      card: '#faf9f6',
      ink: '#242925',
      muted: '#575e58',
      line: '#d8d7ce',
      grid: 'rgba(36,41,37,0.075)',
      accent: '#305c50',
      accentSoft: 'rgba(48,92,80,0.14)',
      accentMid: 'rgba(48,92,80,0.44)',
      warm: '#b35c37',
      warmSoft: 'rgba(179,92,55,0.20)',
      slate: '#4b6675',
      organFill: ['#e8e6de', '#d9e3dd', '#c3d5cb', '#9fbdb0', '#779e8e', '#4c7a6b', '#305c50'],
    };
  }

  let pal = getPalette();
  let activeIdx = 0;
  const qFig = new URLSearchParams(location.search).get('fig');
  if (qFig !== null && /^[0-3]$/.test(qFig)) activeIdx = Number(qFig);

  let paused = reducedMql.matches;
  let visible = true;
  let simTime = 3.2; // start on a rich, expressive frame even if static/reduced-motion
  let lastFrameMs = 0;
  let rafId = 0;
  let cssW = 760;
  let cssH = 256;
  const pointer = { active: false, nx: 0.5, ny: 0.5 };
  const qcHistory = [];
  let lastQcSample = 0;

  // ---------- Analytic phantoms & precomputed physics ----------

  // Scene 0: Abdominal multi-organ phantom (normalized [-1, 1] box)
  // Properties: CT attenuation, T1 (ms), T2 (ms), PD
  const ABD_ORGANS = [
    { name: 'Body',   cx: 0.0,   cy: 0.04,  rx: 0.88, ry: 0.66, ang: 0,     ct: 0.28, t1: 900,  t2: 45,  pd: 0.72, cls: 1 },
    { name: 'Liver',  cx: -0.34, cy: -0.02, rx: 0.36, ry: 0.29, ang: -0.22, ct: 0.52, t1: 810,  t2: 42,  pd: 0.82, cls: 3 },
    { name: 'Spleen', cx: 0.45,  cy: 0.06,  rx: 0.21, ry: 0.16, ang: 0.32,  ct: 0.48, t1: 1320, t2: 61,  pd: 0.86, cls: 4 },
    { name: 'L.Kid',  cx: 0.28,  cy: 0.26,  rx: 0.15, ry: 0.12, ang: -0.35, ct: 0.44, t1: 1190, t2: 76,  pd: 0.88, cls: 5 },
    { name: 'R.Kid',  cx: -0.24, cy: 0.27,  rx: 0.14, ry: 0.11, ang: 0.35,  ct: 0.44, t1: 1190, t2: 76,  pd: 0.88, cls: 5 },
    { name: 'Spine',  cx: 0.0,   cy: 0.36,  rx: 0.15, ry: 0.12, ang: 0,     ct: 0.96, t1: 540,  t2: 32,  pd: 0.34, cls: 6 },
    { name: 'Aorta',  cx: 0.06,  cy: 0.16,  rx: 0.07, ry: 0.07, ang: 0,     ct: 0.78, t1: 1650, t2: 240, pd: 0.96, cls: 2 },
  ];

  // Deterministic pseudo-noise canvas for Scene 0 denoising front
  const noiseCanvas = document.createElement('canvas');
  noiseCanvas.width = 96;
  noiseCanvas.height = 96;
  (function buildNoise() {
    const nctx = noiseCanvas.getContext('2d');
    const img = nctx.createImageData(96, 96);
    let seed = 1337;
    for (let i = 0; i < img.data.length; i += 4) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const v = (seed >>> 24) & 255;
      img.data[i] = v;
      img.data[i + 1] = v;
      img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
    nctx.putImageData(img, 0, 0);
  })();

  // Scene 1: Analytic cranial phantom (ellipses with delta-mu for exact Radon transform)
  const HEAD_ELLIPSES = [
    { cx: 0.0,   cy: 0.0,   rx: 0.78, ry: 0.92, ang: 0.0,   mu: 1.00 },  // outer cranium
    { cx: 0.0,   cy: 0.0,   rx: 0.69, ry: 0.83, ang: 0.0,   mu: -0.76 }, // inner brain cavity (net ~0.24)
    { cx: -0.14, cy: -0.04, rx: 0.09, ry: 0.24, ang: 0.18,  mu: -0.14 }, // left ventricle
    { cx: 0.14,  cy: -0.04, rx: 0.09, ry: 0.24, ang: -0.18, mu: -0.14 }, // right ventricle
    { cx: -0.34, cy: 0.22,  rx: 0.13, ry: 0.09, ang: -0.45, mu: 0.58 },  // dense petrous insert L
    { cx: 0.34,  cy: 0.22,  rx: 0.13, ry: 0.09, ang: 0.45,  mu: 0.58 },  // dense petrous insert R
    { cx: 0.04,  cy: -0.36, rx: 0.14, ry: 0.10, ang: 0.10,  mu: 0.26 },  // anterior focus
    { cx: -0.22, cy: -0.22, rx: 0.08, ry: 0.08, ang: 0.0,   mu: 0.32 },  // landmark insert
  ];

  // Exact analytic intersection length of ray (x0 + t*dx, y0 + t*dy) with rotated ellipse
  function rayEllipseLength(x0, y0, dx, dy, e) {
    const c = Math.cos(e.ang), s = Math.sin(e.ang);
    const ox = x0 - e.cx, oy = y0 - e.cy;
    const lx = (ox * c + oy * s) / e.rx;
    const ly = (-ox * s + oy * c) / e.ry;
    const ux = (dx * c + dy * s) / e.rx;
    const uy = (-dx * s + dy * c) / e.ry;
    const A = ux * ux + uy * uy;
    const B = 2 * (lx * ux + ly * uy);
    const C = lx * lx + ly * ly - 1;
    const disc = B * B - 4 * A * C;
    if (disc <= 0 || A < 1e-12) return 0;
    const sd = Math.sqrt(disc);
    return sd / A; // length in parameter t (unit direction => physical chord length)
  }

  function rayPhantomIntegral(x0, y0, dx, dy) {
    let sum = 0;
    for (let i = 0; i < HEAD_ELLIPSES.length; i++) {
      const e = HEAD_ELLIPSES[i];
      sum += e.mu * rayEllipseLength(x0, y0, dx, dy, e);
    }
    return Math.max(0, sum);
  }

  // Precompute exact mid-plane fan-beam sinogram p(beta, alpha) matching drawCT()
  const CT_ORBIT_NORM = 1 / 0.56; // source radius in phantom-radius units
  const CT_HALF_FAN = 0.42;       // ±24° fan half-angle
  const SINO_W = 180;
  const SINO_H = 64;
  const sinoData = new Float32Array(SINO_W * SINO_H);
  let sinoMax = 1e-6;
  (function buildSinogram() {
    for (let ix = 0; ix < SINO_W; ix++) {
      const beta = (ix / SINO_W) * Math.PI * 2;
      const srcAngle = beta - Math.PI / 2;
      const x0 = Math.cos(srcAngle) * CT_ORBIT_NORM;
      const y0 = Math.sin(srcAngle) * CT_ORBIT_NORM;
      for (let iy = 0; iy < SINO_H; iy++) {
        const f = (iy / (SINO_H - 1)) * 2 - 1;
        const rayAng = srcAngle + Math.PI + f * CT_HALF_FAN;
        const v = rayPhantomIntegral(x0, y0, Math.cos(rayAng), Math.sin(rayAng));
        sinoData[iy * SINO_W + ix] = v;
        if (v > sinoMax) sinoMax = v;
      }
    }
  })();

  const sinoCanvas = document.createElement('canvas');
  sinoCanvas.width = SINO_W;
  sinoCanvas.height = SINO_H;
  let sinoDarkCached = null;

  function ensureSinogramImage(dark) {
    if (sinoDarkCached === dark) return;
    sinoDarkCached = dark;
    const sctx = sinoCanvas.getContext('2d');
    const img = sctx.createImageData(SINO_W, SINO_H);
    for (let i = 0; i < sinoData.length; i++) {
      const v = Math.pow(Math.min(1, sinoData[i] / sinoMax), 0.78);
      let r, g, b;
      if (dark) {
        // #141715 -> #3c695a -> #a9cfbf -> #eaece6
        if (v < 0.55) {
          const u = v / 0.55;
          r = 20 + u * (78 - 20);
          g = 23 + u * (126 - 23);
          b = 21 + u * (110 - 21);
        } else {
          const u = (v - 0.55) / 0.45;
          r = 78 + u * (222 - 78);
          g = 126 + u * (234 - 126);
          b = 110 + u * (224 - 110);
        }
      } else {
        // #f4f2ec -> #9cbcb0 -> #305c50 -> #1f2823
        if (v < 0.5) {
          const u = v / 0.5;
          r = 244 + u * (128 - 244);
          g = 242 + u * (164 - 242);
          b = 236 + u * (151 - 236);
        } else {
          const u = (v - 0.5) / 0.5;
          r = 128 + u * (32 - 128);
          g = 164 + u * (52 - 164);
          b = 151 + u * (46 - 151);
        }
      }
      img.data[i * 4] = Math.round(r);
      img.data[i * 4 + 1] = Math.round(g);
      img.data[i * 4 + 2] = Math.round(b);
      img.data[i * 4 + 3] = 255;
    }
    sctx.putImageData(img, 0, 0);
  }

  // ---------- Utility drawing helpers ----------
  function setFont(size, mono, weight) {
    ctx.font = `${weight || 500} ${size}px ${mono ? 'ui-monospace, SFMono-Regular, Menlo, monospace' : 'system-ui, -apple-system, sans-serif'}`;
  }

  function drawEllipsePath(cx, cy, rx, ry, ang) {
    ctx.beginPath();
    ctx.ellipse(cx, cy, Math.max(0.5, rx), Math.max(0.5, ry), ang || 0, 0, Math.PI * 2);
  }

  function rrect(x, y, w, h, r) {
    const rad = Math.min(r, w * 0.5, h * 0.5);
    ctx.beginPath();
    if (ctx.roundRect) {
      ctx.roundRect(x, y, w, h, rad);
      return;
    }
    ctx.moveTo(x + rad, y);
    ctx.lineTo(x + w - rad, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
    ctx.lineTo(x + w, y + h - rad);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    ctx.lineTo(x + rad, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
    ctx.lineTo(x, y + rad);
    ctx.quadraticCurveTo(x, y, x + rad, y);
    ctx.closePath();
  }

  function mixHex(a, b, t) {
    const u = Math.max(0, Math.min(1, t));
    const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
    const r = Math.round(((pa >> 16) & 255) * (1 - u) + ((pb >> 16) & 255) * u);
    const g = Math.round(((pa >> 8) & 255) * (1 - u) + ((pb >> 8) & 255) * u);
    const bl = Math.round((pa & 255) * (1 - u) + (pb & 255) * u);
    return `rgb(${r},${g},${bl})`;
  }

  function intensityToColor(v) {
    const u = Math.max(0, Math.min(1, v));
    if (pal.dark) {
      return u < 0.55
        ? mixHex('#1a201c', '#4c7566', u / 0.55)
        : mixHex('#4c7566', '#e6ebe2', (u - 0.55) / 0.45);
    }
    return u < 0.55
      ? mixHex('#eceae2', '#6f9687', u / 0.55)
      : mixHex('#6f9687', '#1e2722', (u - 0.55) / 0.45);
  }

  // ---------- Scene 0: Physics-Guided Multimodal Synthesis ----------
  function organSignal(org, modeFrac) {
    // modeFrac in [0, 3): 0 = CT, 1 = T1 GRE, 2 = T2 SPACE
    const ct = org.ct;
    const t1 = org.pd * (1 - Math.exp(-500 / org.t1)) * Math.exp(-12 / org.t2) * 1.65;
    const t2 = org.pd * (1 - Math.exp(-3200 / org.t1)) * Math.exp(-95 / org.t2) * 1.45;
    const vals = [ct, Math.min(1, t1), Math.min(1, t2)];
    const i0 = Math.floor(modeFrac) % 3;
    const i1 = (i0 + 1) % 3;
    const f = modeFrac - Math.floor(modeFrac);
    const smooth = f * f * (3 - 2 * f);
    return vals[i0] * (1 - smooth) + vals[i1] * smooth;
  }

  function drawSynthesis(t, W, H) {
    const pad = 16;
    const narrow = W < 500;
    const cols = 3;
    const gap = narrow ? 10 : 22;
    const panelW = (W - pad * 2 - gap * (cols - 1)) / cols;
    const topY = 26;
    const bodyH = H - topY - 26;
    const rScale = Math.min(panelW * 0.44, bodyH * 0.47);

    const cycle = pointer.active ? pointer.nx * 3 : (t * 0.24) % 3;
    const modeIdx = Math.floor(cycle + 0.5) % 3;
    const modeNames = ['CT · μ(HU)', 'T1 GRE · TR 500', 'T2 SPACE · TE 95'];
    const wipe = pointer.active ? Math.max(0.08, Math.min(0.92, pointer.nx)) : (0.5 + 0.42 * Math.sin(t * 0.9));

    const titles = narrow
      ? ['1. Anatomy', '2. ' + ['CT', 'T1', 'T2'][modeIdx] + ' Prior', '3. Denoising']
      : ['1. Synthetic Anatomy a(x)', '2. Physics Prior · ' + modeNames[modeIdx], '3. Prior-Guided Denoising'];

    for (let col = 0; col < 3; col++) {
      const px = pad + col * (panelW + gap);
      const cx = px + panelW * 0.5;
      const cy = topY + bodyH * 0.5;

      // Subtle panel header
      setFont(narrow ? 10 : 11, true, 600);
      ctx.fillStyle = col === 1 ? pal.accent : pal.muted;
      ctx.textAlign = 'left';
      ctx.fillText(titles[col], px, 18);

      // Soft panel card background
      ctx.fillStyle = pal.card;
      ctx.strokeStyle = pal.line;
      ctx.lineWidth = 1;
      rrect(px, topY, panelW, bodyH, 6);
      ctx.fill();
      ctx.stroke();

      // Clip inside panel
      ctx.save();
      rrect(px + 1, topY + 1, panelW - 2, bodyH - 2, 5);
      ctx.clip();

      // Subtle architectural crosshairs
      ctx.strokeStyle = pal.grid;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx, topY); ctx.lineTo(cx, topY + bodyH);
      ctx.moveTo(px, cy); ctx.lineTo(px + panelW, cy);
      ctx.stroke();

      // Draw abdominal phantom according to stage
      for (let i = 0; i < ABD_ORGANS.length; i++) {
        const o = ABD_ORGANS[i];
        const ox = cx + o.cx * rScale;
        const oy = cy + o.cy * rScale;
        const rx = o.rx * rScale;
        const ry = o.ry * rScale;
        drawEllipsePath(ox, oy, rx, ry, o.ang);

        if (col === 0) {
          ctx.fillStyle = pal.organFill[o.cls];
          ctx.fill();
          ctx.strokeStyle = i === 0 ? pal.muted : pal.accent;
          ctx.lineWidth = i === 0 ? 1 : 1.15;
          ctx.stroke();
        } else {
          const sig = organSignal(o, cycle);
          ctx.fillStyle = intensityToColor(sig);
          ctx.fill();
          ctx.strokeStyle = pal.dark ? 'rgba(234,236,230,0.22)' : 'rgba(36,41,37,0.22)';
          ctx.lineWidth = 0.9;
          ctx.stroke();
        }
      }

      // Stage 1: tiny organ tag callouts on desktop (contrasting ink on Spine)
      if (col === 0 && !narrow) {
        setFont(9, true, 600);
        ctx.textAlign = 'center';
        ctx.fillStyle = pal.ink;
        ctx.fillText('Liver', cx - 0.34 * rScale, cy - 0.01 * rScale);
        ctx.fillStyle = pal.card;
        ctx.fillText('Spine', cx, cy + 0.385 * rScale);
      }

      // Stage 2: subtle physics scanline sweeping vertically
      if (col === 1) {
        const scanY = topY + ((t * 42) % bodyH);
        const grad = ctx.createLinearGradient(0, scanY - 18, 0, scanY + 6);
        grad.addColorStop(0, 'rgba(0,0,0,0)');
        grad.addColorStop(1, pal.accentSoft);
        ctx.fillStyle = grad;
        ctx.fillRect(px, scanY - 18, panelW, 24);
        ctx.strokeStyle = pal.accent;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(px, scanY); ctx.lineTo(px + panelW, scanY);
        ctx.stroke();
      }

      // Stage 3: reverse diffusion denoising front (noisy right of wipe, clean left)
      if (col === 2) {
        const splitX = px + panelW * wipe;
        ctx.save();
        ctx.beginPath();
        ctx.rect(splitX, topY, px + panelW - splitX, bodyH);
        ctx.clip();
        ctx.globalAlpha = pal.dark ? 0.34 : 0.28;
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(noiseCanvas, px, topY, panelW, bodyH);
        ctx.restore();

        ctx.strokeStyle = pal.warm;
        ctx.lineWidth = 1.4;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(splitX, topY + 4);
        ctx.lineTo(splitX, topY + bodyH - 4);
        ctx.stroke();
        ctx.setLineDash([]);

        const tLbl = `t = ${(1 - wipe).toFixed(2)}`;
        setFont(9.5, true, 600);
        const tw = ctx.measureText(tLbl).width + 10;
        const onLeft = splitX > px + panelW * 0.65;
        const bx = onLeft ? splitX - tw - 4 : splitX + 4;
        ctx.fillStyle = pal.card;
        rrect(bx, topY + 5, tw, 15, 3);
        ctx.fill();
        ctx.fillStyle = pal.warm;
        ctx.textAlign = 'left';
        ctx.fillText(tLbl, bx + 5, topY + 15.5);
      }

      ctx.restore();

      // Connecting arrow between stages
      if (col < 2 && !narrow) {
        const ax = px + panelW + 4;
        const ay = topY + bodyH * 0.5;
        ctx.strokeStyle = pal.muted;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(ax, ay); ctx.lineTo(ax + gap - 8, ay);
        ctx.moveTo(ax + gap - 12, ay - 3.5);
        ctx.lineTo(ax + gap - 8, ay);
        ctx.lineTo(ax + gap - 12, ay + 3.5);
        ctx.stroke();
      }
    }

    // Bottom status bar
    setFont(10, true, 500);
    ctx.fillStyle = pal.muted;
    ctx.textAlign = 'left';
    ctx.fillText(narrow ? 'Same anatomy → CT / T1 / T2' : 'Identical anatomy drives CT attenuation & Bloch MR contrast — zero structural drift', pad, H - 8);
  }

  // ---------- Scene 1: Wide-Cone CT Geometry & Radon Sinogram ----------
  function drawCT(t, W, H) {
    ensureSinogramImage(pal.dark);
    const pad = 16;
    const narrow = W < 500;
    const leftW = narrow ? W * 0.46 : W * 0.44;
    const gap = narrow ? 12 : 22;
    const rightX = pad + leftW + gap;
    const rightW = W - rightX - pad;
    const topY = 26;
    const bodyH = H - topY - 26;

    const beta = pointer.active
      ? pointer.nx * Math.PI * 2
      : ((t * 0.55) % (Math.PI * 2));

    // Titles
    setFont(narrow ? 10 : 11, true, 600);
    ctx.fillStyle = pal.accent;
    ctx.textAlign = 'left';
    ctx.fillText(narrow ? '1. Fan-Beam Rays' : '1. Wide-Cone Mid-Plane Fan Beam', pad, 18);
    ctx.fillStyle = pal.muted;
    ctx.fillText(narrow ? '2. Sinogram p(β,α)' : '2. Exact Fan-Beam Sinogram p(β, α)', rightX, 18);

    // Left geometry frame
    ctx.fillStyle = pal.card;
    ctx.strokeStyle = pal.line;
    ctx.lineWidth = 1;
    rrect(pad, topY, leftW, bodyH, 6);
    ctx.fill();
    ctx.stroke();

    const cx = pad + leftW * 0.5;
    const cy = topY + bodyH * 0.5;
    const orbitR = Math.min(leftW, bodyH) * 0.42;
    const phR = orbitR / CT_ORBIT_NORM;

    // Dashed gantry ring
    ctx.save();
    ctx.strokeStyle = pal.line;
    ctx.setLineDash([3, 4]);
    ctx.beginPath();
    ctx.arc(cx, cy, orbitR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Source & curved detector geometry (identical to buildSinogram)
    const srcAngle = beta - Math.PI / 2;
    const sx = cx + Math.cos(srcAngle) * orbitR;
    const sy = cy + Math.sin(srcAngle) * orbitR;
    const nRays = 25;
    const halfFan = CT_HALF_FAN;

    const detPts = [];
    for (let i = 0; i < nRays; i++) {
      const f = (i / (nRays - 1)) * 2 - 1;
      const rayAng = srcAngle + Math.PI + f * halfFan;
      const dx = Math.cos(rayAng), dy = Math.sin(rayAng);
      // Intersect ray with gantry circle from point on circle: chord length = 2*R*cos(f*halfFan)
      const dist = 2 * orbitR * Math.cos(f * halfFan);
      const ex = sx + dx * dist;
      const ey = sy + dy * dist;

      // Exact analytic attenuation along ray in phantom coordinates
      const x0p = (sx - cx) / phR;
      const y0p = (sy - cy) / phR;
      const att = rayPhantomIntegral(x0p, y0p, dx, dy);
      const normAtt = Math.min(1, att / sinoMax);
      detPts.push({ ex, ey, dx, dy, normAtt });

      ctx.strokeStyle = i === Math.floor(nRays / 2)
        ? pal.warm
        : (pal.dark
          ? `rgba(169,207,191,${(0.10 + normAtt * 0.36).toFixed(3)})`
          : `rgba(48,92,80,${(0.08 + normAtt * 0.36).toFixed(3)})`);
      ctx.lineWidth = i === Math.floor(nRays / 2) ? 1.25 : 0.85;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(ex, ey);
      ctx.stroke();
    }

    // Draw curved detector arc + live attenuation profile
    ctx.strokeStyle = pal.accent;
    ctx.lineWidth = 2;
    ctx.beginPath();
    detPts.forEach((pt, idx) => idx === 0 ? ctx.moveTo(pt.ex, pt.ey) : ctx.lineTo(pt.ex, pt.ey));
    ctx.stroke();

    // Instantaneous 1D profile ticks extending slightly outside detector arc
    ctx.strokeStyle = pal.warm;
    ctx.lineWidth = 1.5;
    for (let i = 0; i < detPts.length; i++) {
      const pt = detPts[i];
      const outX = (pt.ex - cx) / orbitR;
      const outY = (pt.ey - cy) / orbitR;
      const h = pt.normAtt * 11;
      ctx.beginPath();
      ctx.moveTo(pt.ex + outX * 2, pt.ey + outY * 2);
      ctx.lineTo(pt.ex + outX * (2 + h), pt.ey + outY * (2 + h));
      ctx.stroke();
    }

    // Draw analytic cranial phantom
    for (let i = 0; i < HEAD_ELLIPSES.length; i++) {
      const e = HEAD_ELLIPSES[i];
      drawEllipsePath(cx + e.cx * phR, cy + e.cy * phR, e.rx * phR, e.ry * phR, e.ang);
      if (i === 0) {
        ctx.fillStyle = pal.dark ? 'rgba(234,236,230,0.75)' : 'rgba(36,41,37,0.78)';
        ctx.fill();
      } else if (i === 1) {
        ctx.fillStyle = pal.dark ? '#1f2622' : '#eae7df';
        ctx.fill();
      } else if (e.mu < 0) {
        ctx.fillStyle = pal.dark ? '#141715' : '#f4f2ec';
        ctx.fill();
      } else {
        ctx.fillStyle = e.mu > 0.4
          ? (pal.dark ? 'rgba(227,154,109,0.72)' : 'rgba(179,92,55,0.62)')
          : pal.accentMid;
        ctx.fill();
      }
    }

    // X-ray source dot
    ctx.fillStyle = pal.warm;
    ctx.beginPath();
    ctx.arc(sx, sy, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = pal.card;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();

    // Right sinogram card
    ctx.fillStyle = pal.card;
    ctx.strokeStyle = pal.line;
    ctx.lineWidth = 1;
    rrect(rightX, topY, rightW, bodyH, 6);
    ctx.fill();
    ctx.stroke();

    const sPad = 10;
    const sx0 = rightX + sPad;
    const sy0 = topY + sPad;
    const sw = rightW - sPad * 2;
    const sh = bodyH - sPad * 2 - 14;

    ctx.save();
    rrect(sx0, sy0, sw, sh, 4);
    ctx.clip();
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(sinoCanvas, sx0, sy0, sw, sh);

    // Subtle trail highlight up to current beta
    const curX = sx0 + (beta / (Math.PI * 2)) * sw;
    ctx.fillStyle = pal.dark ? 'rgba(20,23,21,0.42)' : 'rgba(244,242,236,0.46)';
    ctx.fillRect(curX, sy0, sx0 + sw - curX, sh);

    ctx.strokeStyle = pal.warm;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(curX, sy0);
    ctx.lineTo(curX, sy0 + sh);
    ctx.stroke();
    ctx.restore();

    // Axis ticks under sinogram
    setFont(9.5, true, 500);
    ctx.fillStyle = pal.muted;
    ctx.textAlign = 'left';
    ctx.fillText('0°', sx0, sy0 + sh + 12);
    ctx.textAlign = 'center';
    ctx.fillText('180°', sx0 + sw * 0.5, sy0 + sh + 12);
    ctx.textAlign = 'right';
    ctx.fillText('360°', sx0 + sw, sy0 + sh + 12);

    // Bottom readout
    setFont(10, true, 500);
    ctx.fillStyle = pal.muted;
    ctx.textAlign = 'left';
    const deg = Math.round((beta * 180) / Math.PI) % 360;
    ctx.fillText(`β = ${String(deg).padStart(3, ' ')}°  ·  fan ±24°  ·  exact matched fan-beam line integrals`, pad, H - 8);
  }

  // ---------- Scene 2: Multicontrast k-Space MRI & Bloch Physics ----------
  function drawMRI(t, W, H) {
    const pad = 16;
    const narrow = W < 500;
    const gap = narrow ? 10 : 18;
    const colW = (W - pad * 2 - gap * 2) / 3;
    const topY = 26;
    const bodyH = H - topY - 26;

    const maxSpokes = 42;
    const phase = pointer.active
      ? pointer.nx
      : ((t * 0.16) % 1);
    const nSpokes = Math.max(4, Math.round(4 + phase * (maxSpokes - 4)));
    const teMs = 12 + phase * 118; // TE sweep 12..130 ms

    const titles = narrow
      ? ['1. k-Space', '2. Bloch Curves', '3. T1 | T2 Recon']
      : ['1. Golden-Angle k-Space', '2. Bloch Relaxation (3T)', '3. Dual-Contrast Recon'];

    // --- Col 1: Golden-angle radial k-space ---
    const x1 = pad;
    setFont(narrow ? 10 : 11, true, 600);
    ctx.fillStyle = pal.accent;
    ctx.textAlign = 'left';
    ctx.fillText(titles[0], x1, 18);

    ctx.fillStyle = pal.card;
    ctx.strokeStyle = pal.line;
    ctx.lineWidth = 1;
    rrect(x1, topY, colW, bodyH, 6);
    ctx.fill();
    ctx.stroke();

    const kcx = x1 + colW * 0.5;
    const kcy = topY + bodyH * 0.5;
    const kR = Math.min(colW, bodyH) * 0.42;

    // Concentric frequency rings + axes
    ctx.strokeStyle = pal.grid;
    ctx.lineWidth = 1;
    [0.33, 0.66, 1.0].forEach(r => {
      ctx.beginPath();
      ctx.arc(kcx, kcy, kR * r, 0, Math.PI * 2);
      ctx.stroke();
    });
    ctx.beginPath();
    ctx.moveTo(kcx - kR - 4, kcy); ctx.lineTo(kcx + kR + 4, kcy);
    ctx.moveTo(kcx, kcy - kR - 4); ctx.lineTo(kcx, kcy + kR + 4);
    ctx.stroke();

    // Exact MRI radial golden angle (Winkelmann et al.): 180° / phi = pi * (sqrt(5) - 1) / 2 ≈ 111.246°
    const GOLDEN = (Math.PI * (Math.sqrt(5) - 1)) / 2;
    for (let k = 0; k < nSpokes; k++) {
      const ang = k * GOLDEN;
      const isLatest = k === nSpokes - 1;
      const age = (k + 1) / nSpokes;
      ctx.strokeStyle = isLatest
        ? pal.warm
        : (pal.dark
          ? `rgba(169,207,191,${(0.18 + age * 0.45).toFixed(3)})`
          : `rgba(48,92,80,${(0.16 + age * 0.42).toFixed(3)})`);
      ctx.lineWidth = isLatest ? 1.8 : 0.9;
      ctx.beginPath();
      ctx.moveTo(kcx - Math.cos(ang) * kR, kcy - Math.sin(ang) * kR);
      ctx.lineTo(kcx + Math.cos(ang) * kR, kcy + Math.sin(ang) * kR);
      ctx.stroke();
    }

    // DC center glow
    const dcGrad = ctx.createRadialGradient(kcx, kcy, 0, kcx, kcy, kR * 0.25);
    dcGrad.addColorStop(0, pal.accent);
    dcGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = dcGrad;
    ctx.beginPath();
    ctx.arc(kcx, kcy, kR * 0.25, 0, Math.PI * 2);
    ctx.fill();

    // --- Col 2: Real 3T Bloch relaxation curves (Mxy decay) ---
    const x2 = pad + colW + gap;
    setFont(narrow ? 10 : 11, true, 600);
    ctx.fillStyle = pal.muted;
    ctx.textAlign = 'left';
    ctx.fillText(titles[1], x2, 18);

    ctx.fillStyle = pal.card;
    ctx.strokeStyle = pal.line;
    rrect(x2, topY, colW, bodyH, 6);
    ctx.fill();
    ctx.stroke();

    const gx = x2 + 14, gy = topY + 18;
    const gw = colW - 26, gh = bodyH - 42;

    // Axes
    ctx.strokeStyle = pal.line;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(gx, gy); ctx.lineTo(gx, gy + gh); ctx.lineTo(gx + gw, gy + gh);
    ctx.stroke();

    const tissues = [
      { label: 'CSF', t2: 260, color: pal.slate },
      { label: 'GM',  t2: 85,  color: pal.accent },
      { label: 'WM',  t2: 65,  color: pal.warm },
    ];
    const maxTE = 160;
    tissues.forEach((ts, ti) => {
      ctx.strokeStyle = ts.color;
      ctx.lineWidth = 1.65;
      ctx.beginPath();
      for (let i = 0; i <= 48; i++) {
        const te = (i / 48) * maxTE;
        const val = Math.exp(-te / ts.t2);
        const px = gx + (te / maxTE) * gw;
        const py = gy + gh * (1 - val * 0.92);
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.stroke();

      // Current TE dot
      const curVal = Math.exp(-teMs / ts.t2);
      const dx = gx + (teMs / maxTE) * gw;
      const dy = gy + gh * (1 - curVal * 0.92);
      ctx.fillStyle = ts.color;
      ctx.beginPath();
      ctx.arc(dx, dy, 3.2, 0, Math.PI * 2);
      ctx.fill();

      // Legend
      setFont(9, true, 600);
      ctx.fillStyle = ts.color;
      ctx.textAlign = 'left';
      ctx.fillText(ts.label, gx + 4 + ti * (narrow ? 28 : 42), gy + gh + 16);
    });

    // Vertical TE cursor
    const teX = gx + (teMs / maxTE) * gw;
    ctx.strokeStyle = pal.muted;
    ctx.lineWidth = 1;
    ctx.setLineDash([2, 3]);
    ctx.beginPath();
    ctx.moveTo(teX, gy); ctx.lineTo(teX, gy + gh);
    ctx.stroke();
    ctx.setLineDash([]);

    setFont(9, true, 500);
    ctx.fillStyle = pal.muted;
    ctx.textAlign = 'right';
    ctx.fillText(`TE ${Math.round(teMs)}ms`, gx + gw, gy + 8);

    // --- Col 3: Progressive dual-contrast brain recon (T1w left | T2w right) ---
    const x3 = pad + (colW + gap) * 2;
    setFont(narrow ? 10 : 11, true, 600);
    ctx.fillStyle = pal.muted;
    ctx.textAlign = 'left';
    ctx.fillText(titles[2], x3, 18);

    ctx.fillStyle = pal.card;
    ctx.strokeStyle = pal.line;
    rrect(x3, topY, colW, bodyH, 6);
    ctx.fill();
    ctx.stroke();

    const bcx = x3 + colW * 0.5;
    const bcy = topY + bodyH * 0.5;
    const bR = Math.min(colW, bodyH) * 0.42;
    const streakAmp = Math.max(0, 1 - (nSpokes - 4) / (maxSpokes - 8));

    ctx.save();
    rrect(x3 + 1, topY + 1, colW - 2, bodyH - 2, 5);
    ctx.clip();

    // Draw T1w (left half) and T2w (right half)
    for (let side = 0; side < 2; side++) {
      ctx.save();
      ctx.beginPath();
      if (side === 0) ctx.rect(x3, topY, colW * 0.5, bodyH);
      else ctx.rect(x3 + colW * 0.5, topY, colW * 0.5, bodyH);
      ctx.clip();

      const isT2 = side === 1;
      // Outer skull/cortex
      drawEllipsePath(bcx, bcy, bR * 0.86, bR * 0.98, 0);
      ctx.fillStyle = intensityToColor(isT2 ? 0.52 : 0.48);
      ctx.fill();
      // White matter interior
      drawEllipsePath(bcx, bcy, bR * 0.70, bR * 0.82, 0);
      ctx.fillStyle = intensityToColor(isT2 ? 0.34 : 0.72);
      ctx.fill();
      // Ventricles (CSF: dark on T1, bright on T2)
      [-0.17, 0.17].forEach((ox, vi) => {
        drawEllipsePath(bcx + ox * bR, bcy - 0.04 * bR, bR * 0.11, bR * 0.28, vi === 0 ? 0.18 : -0.18);
        ctx.fillStyle = intensityToColor(isT2 ? 0.95 : 0.12);
        ctx.fill();
      });
      // Focal hyperintense T2 lesion on right hemisphere
      drawEllipsePath(bcx + 0.36 * bR, bcy - 0.18 * bR, bR * 0.12, bR * 0.10, 0.25);
      ctx.fillStyle = isT2 ? pal.warm : intensityToColor(0.32);
      ctx.fill();
      ctx.restore();
    }

    // Radial undersampling streaks that cleanly vanish as nSpokes increases
    if (streakAmp > 0.03) {
      ctx.strokeStyle = pal.dark
        ? `rgba(169,207,191,${(streakAmp * 0.35).toFixed(3)})`
        : `rgba(48,92,80,${(streakAmp * 0.30).toFixed(3)})`;
      ctx.lineWidth = 1;
      for (let k = 0; k < 14; k++) {
        const a = k * GOLDEN + 0.4;
        ctx.beginPath();
        ctx.moveTo(bcx - Math.cos(a) * bR * 1.25, bcy - Math.sin(a) * bR * 1.25);
        ctx.lineTo(bcx + Math.cos(a) * bR * 1.25, bcy + Math.sin(a) * bR * 1.25);
        ctx.stroke();
      }
    }

    // Center split hairline
    ctx.strokeStyle = pal.line;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(bcx, topY + 6); ctx.lineTo(bcx, topY + bodyH - 6);
    ctx.stroke();

    setFont(9.5, true, 600);
    ctx.fillStyle = pal.muted;
    ctx.textAlign = 'left';
    ctx.fillText('T1w', x3 + 8, topY + 15);
    ctx.textAlign = 'right';
    ctx.fillText('T2w', x3 + colW - 8, topY + 15);
    ctx.restore();

    setFont(10, true, 500);
    ctx.fillStyle = pal.muted;
    ctx.textAlign = 'left';
    ctx.fillText(`spokes = ${nSpokes}/${maxSpokes}  ·  Δθ = 111.25°  ·  undersampling streaks decay as k-space fills`, pad, H - 8);
  }

  // ---------- Scene 3: Deformable Registration & Self-Aware QC ----------
  function dispField(u, v, t, strainBoost) {
    // u, v in [-1, 1]
    const w = Math.sin(t * 0.85);
    // Smooth respiratory + rotational shear
    let dx = 0.085 * Math.sin(Math.PI * v * 0.85 + t * 0.7) * Math.exp(-(u * u + v * v) * 0.45);
    let dy = 0.075 * Math.cos(Math.PI * u * 0.85 - t * 0.6) * Math.exp(-(u * u + v * v) * 0.45) + 0.03 * w;

    // Periodic local high-strain stress pulse OR interactive pointer push
    const px = pointer.active ? (pointer.nx * 2 - 1) * 1.15 : 0.28 * Math.cos(t * 0.55);
    const py = pointer.active ? (pointer.ny * 2 - 1) * 0.95 : 0.16 * Math.sin(t * 0.7);
    const amp = pointer.active ? 0.34 : (0.14 + 0.19 * Math.max(0, Math.sin(t * 0.52 - 0.6)));
    const du = u - px, dv = v - py;
    const r2 = du * du + dv * dv;
    const g = Math.exp(-r2 / 0.11) * amp * (strainBoost || 1);
    // Radial pinch produces measurable Jacobian drop (< 0.35 when strong)
    dx -= du * g * 2.1;
    dy -= dv * g * 2.1;
    return [dx, dy];
  }

  function organContourPoint(a) {
    return [
      0.48 * Math.cos(a) + 0.06 * Math.cos(2 * a),
      0.46 * Math.sin(a) - 0.05 * Math.sin(3 * a),
    ];
  }

  function pointInPoly(px, py, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i][0], yi = poly[i][1];
      const xj = poly[j][0], yj = poly[j][1];
      if (((yi > py) !== (yj > py)) && (px < ((xj - xi) * (py - yi)) / (yj - yi) + xi)) inside = !inside;
    }
    return inside;
  }

  function computeContourDice(fixedPoly, warpedPoly) {
    let fCnt = 0, wCnt = 0, inter = 0;
    const gx = 24, gy = 20;
    for (let j = 0; j < gy; j++) {
      const y = -0.82 + (j + 0.5) * (1.64 / gy);
      for (let i = 0; i < gx; i++) {
        const x = -0.82 + (i + 0.5) * (1.64 / gx);
        const inF = pointInPoly(x, y, fixedPoly);
        const inW = pointInPoly(x, y, warpedPoly);
        if (inF) fCnt++;
        if (inW) wCnt++;
        if (inF && inW) inter++;
      }
    }
    return (fCnt + wCnt) > 0 ? (2 * inter) / (fCnt + wCnt) : 0;
  }

  function drawRegistration(t, W, H) {
    const pad = 16;
    const narrow = W < 500;
    const gap = narrow ? 12 : 20;
    const leftW = narrow ? W * 0.54 : W * 0.54;
    const rightX = pad + leftW + gap;
    const rightW = W - rightX - pad;
    const topY = 26;
    const bodyH = H - topY - 26;

    setFont(narrow ? 10 : 11, true, 600);
    ctx.fillStyle = pal.accent;
    ctx.textAlign = 'left';
    ctx.fillText(narrow ? '1. Deformation Mesh φ(x)' : '1. Diffeomorphic Mesh φ(x) & Jacobian Strain', pad, 18);
    ctx.fillStyle = pal.muted;
    ctx.fillText(narrow ? '2. Self-Aware QC' : '2. Automated Registration QC', rightX, 18);

    // Left mesh card
    ctx.fillStyle = pal.card;
    ctx.strokeStyle = pal.line;
    ctx.lineWidth = 1;
    rrect(pad, topY, leftW, bodyH, 6);
    ctx.fill();
    ctx.stroke();

    const cols = 12, rows = 8;
    const mPad = 14;
    const mx0 = pad + mPad, my0 = topY + mPad;
    const mw = leftW - mPad * 2, mh = bodyH - mPad * 2;
    const duStep = 2 / cols, dvStep = 2 / rows;

    const pts = [];
    for (let j = 0; j <= rows; j++) {
      const row = [];
      const v = (j / rows) * 2 - 1;
      for (let i = 0; i <= cols; i++) {
        const u = (i / cols) * 2 - 1;
        const [dx, dy] = dispField(u, v, t, 1);
        const wu = u + dx;
        const wv = v + dy;
        row.push({
          wu, wv,
          x: mx0 + ((wu + 1) * 0.5) * mw,
          y: my0 + ((wv + 1) * 0.5) * mh,
        });
      }
      pts.push(row);
    }

    // Compute exact 2D discrete Jacobian determinant per cell and shade stressed cells
    let minDet = 9.9;
    let foldCells = 0;
    ctx.save();
    rrect(pad + 1, topY + 1, leftW - 2, bodyH - 2, 5);
    ctx.clip();

    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const p00 = pts[j][i], p10 = pts[j][i + 1], p01 = pts[j + 1][i], p11 = pts[j + 1][i + 1];
        const dxdU = ((p10.wu - p00.wu) + (p11.wu - p01.wu)) / (2 * duStep);
        const dydU = ((p10.wv - p00.wv) + (p11.wv - p01.wv)) / (2 * duStep);
        const dxdV = ((p01.wu - p00.wu) + (p11.wu - p10.wu)) / (2 * dvStep);
        const dydV = ((p01.wv - p00.wv) + (p11.wv - p10.wv)) / (2 * dvStep);
        const det = dxdU * dydV - dxdV * dydU;
        if (det < minDet) minDet = det;
        if (det < 0.35) foldCells++;

        if (det < 0.62) {
          const sev = Math.min(1, (0.62 - det) / 0.52);
          ctx.fillStyle = pal.dark
            ? `rgba(227,154,109,${(0.10 + sev * 0.42).toFixed(3)})`
            : `rgba(179,92,55,${(0.08 + sev * 0.38).toFixed(3)})`;
          ctx.beginPath();
          ctx.moveTo(p00.x, p00.y);
          ctx.lineTo(p10.x, p10.y);
          ctx.lineTo(p11.x, p11.y);
          ctx.lineTo(p01.x, p01.y);
          ctx.closePath();
          ctx.fill();
        }
      }
    }

    // Draw deformed mesh grid lines
    ctx.strokeStyle = pal.dark ? 'rgba(169,207,191,0.24)' : 'rgba(48,92,80,0.22)';
    ctx.lineWidth = 0.85;
    for (let j = 0; j <= rows; j++) {
      ctx.beginPath();
      for (let i = 0; i <= cols; i++) {
        const p = pts[j][i];
        if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
      }
      ctx.stroke();
    }
    for (let i = 0; i <= cols; i++) {
      ctx.beginPath();
      for (let j = 0; j <= rows; j++) {
        const p = pts[j][i];
        if (j === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
      }
      ctx.stroke();
    }

    // Fixed target organ contour (solid charcoal) vs Warped moving contour (dashed accent)
    const steps = 40;
    const fixedPoly = [];
    const warpedPoly = [];
    for (let k = 0; k < steps; k++) {
      const a = (k / steps) * Math.PI * 2;
      const [u, v] = organContourPoint(a);
      const [dx, dy] = dispField(u, v, t, 1);
      fixedPoly.push([u, v]);
      warpedPoly.push([u + dx, v + dy]);
    }
    const dice = computeContourDice(fixedPoly, warpedPoly);

    ctx.strokeStyle = pal.ink;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    fixedPoly.forEach(([u, v], k) => {
      const x = mx0 + ((u + 1) * 0.5) * mw;
      const y = my0 + ((v + 1) * 0.5) * mh;
      if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.stroke();

    ctx.strokeStyle = minDet < 0.35 ? pal.warm : pal.accent;
    ctx.lineWidth = 1.8;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    warpedPoly.forEach(([u, v], k) => {
      const x = mx0 + ((u + 1) * 0.5) * mw;
      const y = my0 + ((v + 1) * 0.5) * mh;
      if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    // Update QC sparkline history at steady rate
    if (Math.abs(t - lastQcSample) > 0.14) {
      lastQcSample = t;
      qcHistory.push(Math.max(-0.1, Math.min(1.15, minDet)));
      if (qcHistory.length > 48) qcHistory.shift();
    }

    // Right QC panel
    ctx.fillStyle = pal.card;
    ctx.strokeStyle = pal.line;
    ctx.lineWidth = 1;
    rrect(rightX, topY, rightW, bodyH, 6);
    ctx.fill();
    ctx.stroke();

    const flagged = minDet < 0.35;
    const rx0 = rightX + 12;
    const rw = rightW - 24;

    // Verdict pill
    const pillH = 22;
    ctx.fillStyle = flagged ? pal.warmSoft : pal.accentSoft;
    ctx.strokeStyle = flagged ? pal.warm : pal.accent;
    ctx.lineWidth = 1;
    rrect(rx0, topY + 12, rw, pillH, 4);
    ctx.fill();
    ctx.stroke();

    setFont(narrow ? 9.5 : 10.5, true, 600);
    ctx.fillStyle = flagged ? pal.warm : pal.accent;
    ctx.textAlign = 'left';
    ctx.fillText(flagged ? '● FLAG · local strain / fold' : '● PASS · diffeomorphic', rx0 + 8, topY + 26.5);

    // Two clean metric bars
    const metrics = [
      { label: 'Dice overlap', val: dice.toFixed(2), pct: dice, color: pal.accent },
      { label: 'Min det J_φ',  val: minDet.toFixed(2), pct: Math.max(0, Math.min(1, minDet)), color: flagged ? pal.warm : pal.accent },
    ];
    metrics.forEach((m, idx) => {
      const y = topY + 50 + idx * 34;
      setFont(10, true, 500);
      ctx.fillStyle = pal.muted;
      ctx.textAlign = 'left';
      ctx.fillText(m.label, rx0, y);
      ctx.fillStyle = m.color;
      ctx.textAlign = 'right';
      ctx.fillText(m.val, rx0 + rw, y);

      ctx.fillStyle = pal.grid;
      rrect(rx0, y + 6, rw, 5, 3);
      ctx.fill();
      ctx.fillStyle = m.color;
      rrect(rx0, y + 6, Math.max(4, rw * m.pct), 5, 3);
      ctx.fill();
    });

    // Sparkline of min det J_phi with QC gate line at 0.35
    const spY = topY + 124;
    const spH = Math.max(32, topY + bodyH - spY - 14);
    if (spH > 22) {
      const gateY = spY + spH * (1 - 0.35 / 1.15);
      ctx.strokeStyle = pal.warm;
      ctx.lineWidth = 0.9;
      ctx.setLineDash([2, 3]);
      ctx.beginPath();
      ctx.moveTo(rx0, gateY); ctx.lineTo(rx0 + rw, gateY);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.strokeStyle = pal.accent;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let i = 0; i < qcHistory.length; i++) {
        const px = rx0 + (i / (qcHistory.length - 1)) * rw;
        const norm = Math.max(0, Math.min(1, qcHistory[i] / 1.15));
        const py = spY + spH * (1 - norm);
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.stroke();

      setFont(8.5, true, 500);
      ctx.fillStyle = pal.warm;
      ctx.textAlign = 'left';
      ctx.fillText('QC gate 0.35', rx0, gateY - 3);
    }

    setFont(10, true, 500);
    ctx.fillStyle = pal.muted;
    ctx.textAlign = 'left';
    ctx.fillText(
      narrow
        ? `min det J = ${minDet.toFixed(2)} · hover mesh to test QC`
        : `solid: fixed target  ·  dashed: warped moving  ·  hover mesh to perturb (${foldCells} stressed cells)`,
      pad, H - 8
    );
  }

  // ---------- Frame scheduler & controls ----------
  function resize() {
    const rect = canvas.getBoundingClientRect();
    cssW = Math.max(280, Math.round(rect.width));
    cssH = Math.max(180, Math.round(rect.height));
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function renderFrame() {
    ctx.clearRect(0, 0, cssW, cssH);
    ctx.fillStyle = pal.bg;
    ctx.fillRect(0, 0, cssW, cssH);
    if (activeIdx === 0) drawCT(simTime, cssW, cssH);
    else if (activeIdx === 1) drawMRI(simTime, cssW, cssH);
    else if (activeIdx === 2) drawRegistration(simTime, cssW, cssH);
    else drawSynthesis(simTime, cssW, cssH);
  }

  function tick(now) {
    rafId = 0;
    if (paused || !visible || document.hidden) return;
    const dt = lastFrameMs ? Math.min(0.06, (now - lastFrameMs) / 1000) : 0.016;
    lastFrameMs = now;
    simTime += dt;
    renderFrame();
    rafId = requestAnimationFrame(tick);
  }

  function ensureRunning() {
    if (!paused && visible && !document.hidden && !rafId) {
      lastFrameMs = 0;
      rafId = requestAnimationFrame(tick);
    }
  }

  function selectScene(idx) {
    activeIdx = Math.max(0, Math.min(SCENES.length - 1, idx));
    const sc = SCENES[activeIdx];
    tabBtns.forEach((b, i) => {
      const sel = i === activeIdx;
      b.setAttribute('aria-selected', String(sel));
      b.tabIndex = sel ? 0 : -1;
    });
    if (panelEl && tabBtns[activeIdx] && tabBtns[activeIdx].id) {
      panelEl.setAttribute('aria-labelledby', tabBtns[activeIdx].id);
    }
    if (captionEl) captionEl.textContent = sc.caption;
    if (eqEl) eqEl.textContent = sc.eq;
    renderFrame();
  }

  function updatePauseButton() {
    if (!pauseBtn) return;
    pauseBtn.textContent = paused ? 'Play' : 'Pause';
    pauseBtn.setAttribute('aria-pressed', String(paused));
  }

  tabBtns.forEach((btn, idx) => {
    btn.addEventListener('click', () => selectScene(idx));
    btn.addEventListener('keydown', e => {
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        const next = (idx + (e.key === 'ArrowRight' ? 1 : SCENES.length - 1)) % SCENES.length;
        selectScene(next);
        tabBtns[next].focus();
      }
    });
  });

  if (pauseBtn) {
    pauseBtn.addEventListener('click', () => {
      paused = !paused;
      updatePauseButton();
      if (paused) {
        if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
      } else {
        ensureRunning();
      }
    });
  }

  function updatePointer(e) {
    const r = canvas.getBoundingClientRect();
    if (!r.width || !r.height) return;
    pointer.active = true;
    pointer.nx = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
    pointer.ny = Math.max(0, Math.min(1, (e.clientY - r.top) / r.height));
    if (paused) renderFrame();
  }
  canvas.addEventListener('pointermove', updatePointer);
  canvas.addEventListener('pointerdown', updatePointer);
  canvas.addEventListener('pointerleave', () => { pointer.active = false; });

  function sampleMinDet(t) {
    const cols = 12, rows = 8, duStep = 2 / cols, dvStep = 2 / rows;
    const pts = [];
    for (let j = 0; j <= rows; j++) {
      const row = [], v = (j / rows) * 2 - 1;
      for (let i = 0; i <= cols; i++) {
        const u = (i / cols) * 2 - 1;
        const [dx, dy] = dispField(u, v, t, 1);
        row.push([u + dx, v + dy]);
      }
      pts.push(row);
    }
    let minD = 9.9;
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const p00 = pts[j][i], p10 = pts[j][i + 1], p01 = pts[j + 1][i], p11 = pts[j + 1][i + 1];
        const dxdU = ((p10[0] - p00[0]) + (p11[0] - p01[0])) / (2 * duStep);
        const dydU = ((p10[1] - p00[1]) + (p11[1] - p01[1])) / (2 * duStep);
        const dxdV = ((p01[0] - p00[0]) + (p11[0] - p10[0])) / (2 * dvStep);
        const dydV = ((p01[1] - p00[1]) + (p11[1] - p10[1])) / (2 * dvStep);
        const det = dxdU * dydV - dxdV * dydU;
        if (det < minD) minD = det;
      }
    }
    return Math.max(-0.1, Math.min(1.15, minD));
  }

  for (let s = 47; s >= 0; s--) {
    qcHistory.push(sampleMinDet(simTime - s * 0.14));
  }
  lastQcSample = simTime;

  if (darkMql.addEventListener) {
    darkMql.addEventListener('change', () => {
      pal = getPalette();
      renderFrame();
    });
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && rafId) { cancelAnimationFrame(rafId); rafId = 0; }
    else ensureRunning();
  });

  if ('IntersectionObserver' in window) {
    new IntersectionObserver(entries => {
      visible = entries.some(e => e.isIntersecting);
      if (!visible && rafId) { cancelAnimationFrame(rafId); rafId = 0; }
      else ensureRunning();
    }, { threshold: 0.05 }).observe(canvas);
  }

  let resizeTimer = 0;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => { resize(); renderFrame(); }, 80);
  });

  resize();
  updatePauseButton();
  selectScene(activeIdx);
  ensureRunning();
})();
