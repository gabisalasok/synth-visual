/* Componentes reutilizables estilo Massive + iOS System Clean:
   - Perillas rotatorias SVG con arco LED de valor, arco de modulación y badges de LFO.
   - Iconos vectoriales construidos por DOM (cero innerHTML). */
(function (root) {
  'use strict';

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  const ICONS = {
    play: [['polygon', { points: '6,4 19,12 6,20' }]],
    pause: [
      ['rect', { x: '6', y: '4', width: '4', height: '16', rx: '1' }],
      ['rect', { x: '14', y: '4', width: '4', height: '16', rx: '1' }],
    ],
    stop: [['rect', { x: '5', y: '5', width: '14', height: '14', rx: '2' }]],
    rec: [['circle', { cx: '12', cy: '12', r: '6.5' }]],
    loop: [
      ['path', { d: 'M17 2l4 4-4 4' }],
      ['path', { d: 'M3 11v-1a4 4 0 0 1 4-4h14' }],
      ['path', { d: 'M7 22l-4-4 4-4' }],
      ['path', { d: 'M21 13v1a4 4 0 0 1-4 4H3' }],
    ],
    random: [
      ['rect', { x: '3', y: '3', width: '18', height: '18', rx: '4' }],
      ['circle', { cx: '8.5', cy: '8.5', r: '1.3' }],
      ['circle', { cx: '15.5', cy: '8.5', r: '1.3' }],
      ['circle', { cx: '12', cy: '12', r: '1.3' }],
      ['circle', { cx: '8.5', cy: '15.5', r: '1.3' }],
      ['circle', { cx: '15.5', cy: '15.5', r: '1.3' }],
    ],
    undo: [
      ['path', { d: 'M9 14L4 9l5-5' }],
      ['path', { d: 'M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5v0a5.5 5.5 0 0 1-5.5 5.5H11' }],
    ],
    camera: [
      ['path', { d: 'M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z' }],
      ['circle', { cx: '12', cy: '13', r: '4' }],
    ],
    fullscreen: [
      ['path', { d: 'M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3' }],
    ],
    expand: [
      ['polyline', { points: '15 3 21 3 21 9' }],
      ['polyline', { points: '9 21 3 21 3 15' }],
      ['line', { x1: '21', y1: '3', x2: '14', y2: '10' }],
      ['line', { x1: '3', y1: '21', x2: '10', y2: '14' }],
    ],
    exitFull: [
      ['path', { d: 'M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3' }],
    ],
    theme: [
      ['circle', { cx: '12', cy: '12', r: '4' }],
      ['path', { d: 'M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32l1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32l1.41-1.41' }],
    ],
    prev: [['polyline', { points: '15 18 9 12 15 6' }]],
    next: [['polyline', { points: '9 18 15 12 9 6' }]],
    swap: [
      ['path', { d: 'M16 3l4 4-4 4' }],
      ['path', { d: 'M20 7H4' }],
      ['path', { d: 'M8 21l-4-4 4-4' }],
      ['path', { d: 'M4 17h16' }],
    ],
    reset: [
      ['path', { d: 'M3 12a9 9 0 1 0 3-6.7L3 8' }],
      ['path', { d: 'M3 3v5h5' }],
    ],
    power: [
      ['path', { d: 'M18.36 6.64a9 9 0 1 1-12.73 0' }],
      ['line', { x1: '12', y1: '2', x2: '12', y2: '12' }],
    ],
    video: [
      ['polygon', { points: '23 7 16 12 23 17 23 7' }],
      ['rect', { x: '1', y: '5', width: '15', height: '14', rx: '2', ry: '2' }],
    ],
    eyeOff: [
      ['path', { d: 'M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94' }],
      ['path', { d: 'M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19' }],
      ['line', { x1: '1', y1: '1', x2: '23', y2: '23' }],
    ],
  };

  function makeIcon(name, fill = false) {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('class', 'ico');
    svg.setAttribute('aria-hidden', 'true');
    if (fill) {
      svg.setAttribute('fill', 'currentColor');
      svg.setAttribute('stroke', 'none');
    } else {
      svg.setAttribute('fill', 'none');
      svg.setAttribute('stroke', 'currentColor');
      svg.setAttribute('stroke-width', '2');
      svg.setAttribute('stroke-linecap', 'round');
      svg.setAttribute('stroke-linejoin', 'round');
    }
    const shapes = ICONS[name] || [];
    for (const [tag, attrs] of shapes) {
      const node = document.createElementNS(SVG_NS, tag);
      for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
      svg.appendChild(node);
    }
    return svg;
  }

  function setButtonIcon(btn, name, fill = false) {
    btn.replaceChildren(makeIcon(name, fill));
  }

  const ARC_LEN = 2 * Math.PI * 20 * 0.75;

  function createKnob(opts) {
    const {
      label,
      full = label,
      min = 0,
      max = 100,
      step = 1,
      def = min,
      value = def,
      format = (v) => String(Math.round(v)),
      showSlots = false,
      onChange,
      onGrabStart,
      onGrabEnd,
    } = opts;

    const rootEl = document.createElement('div');
    rootEl.className = 'knob';
    rootEl.tabIndex = 0;
    rootEl.setAttribute('role', 'slider');
    rootEl.setAttribute('aria-label', full);
    rootEl.setAttribute('aria-valuemin', min);
    rootEl.setAttribute('aria-valuemax', max);

    const dial = document.createElement('div');
    dial.className = 'k-dial';

    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 52 52');
    svg.classList.add('k-svg');

    const track = document.createElementNS(SVG_NS, 'circle');
    track.setAttribute('cx', '26');
    track.setAttribute('cy', '26');
    track.setAttribute('r', '20');
    track.setAttribute('class', 'k-track');
    track.setAttribute('stroke-dasharray', `${ARC_LEN.toFixed(2)} 200`);

    const modArc = document.createElementNS(SVG_NS, 'circle');
    modArc.setAttribute('cx', '26');
    modArc.setAttribute('cy', '26');
    modArc.setAttribute('r', '20');
    modArc.setAttribute('class', 'k-mod');
    modArc.setAttribute('stroke-dasharray', '0 200');

    const valArc = document.createElementNS(SVG_NS, 'circle');
    valArc.setAttribute('cx', '26');
    valArc.setAttribute('cy', '26');
    valArc.setAttribute('r', '20');
    valArc.setAttribute('class', 'k-val-arc');
    valArc.setAttribute('stroke-dasharray', '0 200');

    svg.append(track, modArc, valArc);

    const cap = document.createElement('div');
    cap.className = 'k-cap';
    const ptr = document.createElement('i');
    ptr.className = 'k-ptr';
    cap.appendChild(ptr);
    dial.append(svg, cap);

    const nameEl = document.createElement('span');
    nameEl.className = 'k-name';
    nameEl.textContent = label;

    const valEl = document.createElement('output');
    valEl.className = 'k-val';

    let slotsEl = null;
    const slotBtns = [];
    if (showSlots) {
      slotsEl = document.createElement('div');
      slotsEl.className = 'k-slots';
      for (let i = 0; i < 4; i++) {
        const s = document.createElement('span');
        s.className = 'k-slot';
        s.textContent = String(i + 1);
        slotsEl.appendChild(s);
        slotBtns.push(s);
      }
    }

    rootEl.append(dial, nameEl, valEl);
    if (slotsEl) rootEl.appendChild(slotsEl);

    let cur = value;
    let modVal = value;
    let grabY = null;
    let startVal = value;
    let lastRenderedCur = NaN;
    let lastRenderedMod = NaN;
    let lastModded = false;
    let lastSlotMask = -1;

    const snap = (v) => {
      const clamped = clamp(v, min, max);
      const stepped = Math.round((clamped - min) / step) * step + min;
      return +clamp(stepped, min, max).toFixed(4);
    };

    const render = () => {
      const span = max - min || 1;
      if (cur !== lastRenderedCur) {
        const p = clamp((cur - min) / span, 0, 1);
        const angle = -135 + p * 270;
        cap.style.transform = `rotate(${angle.toFixed(1)}deg)`;
        valArc.setAttribute('stroke-dasharray', `${(p * ARC_LEN).toFixed(2)} 200`);
        valEl.textContent = format(cur);
        rootEl.setAttribute('aria-valuenow', String(cur));
        lastRenderedCur = cur;
      }
      if (modVal !== lastRenderedMod) {
        const m = clamp((modVal - min) / span, 0, 1);
        modArc.setAttribute('stroke-dasharray', `${(m * ARC_LEN).toFixed(2)} 200`);
        const isMod = Math.abs(modVal - cur) > step * 0.5;
        if (isMod !== lastModded) {
          rootEl.classList.toggle('modded', isMod);
          lastModded = isMod;
        }
        lastRenderedMod = modVal;
      }
    };

    const commit = (next) => {
      const v = snap(next);
      if (v === cur) return;
      cur = v;
      modVal = v;
      render();
      if (onChange) onChange(v);
    };

    dial.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      dial.setPointerCapture(e.pointerId);
      grabY = e.clientY;
      startVal = cur;
      rootEl.classList.add('active');
      rootEl.focus();
      if (onGrabStart) onGrabStart();
    });

    dial.addEventListener('pointermove', (e) => {
      if (grabY === null) return;
      const dy = grabY - e.clientY;
      const range = max - min;
      const sens = e.shiftKey ? 320 : 130;
      commit(startVal + (dy / sens) * range);
    });

    const endGrab = () => {
      if (grabY !== null) {
        grabY = null;
        rootEl.classList.remove('active');
        if (onGrabEnd) onGrabEnd();
      }
    };
    dial.addEventListener('pointerup', endGrab);
    dial.addEventListener('pointercancel', endGrab);
    dial.addEventListener('dblclick', () => commit(def));

    rootEl.addEventListener('wheel', (e) => {
      e.preventDefault();
      const delta = (e.deltaY < 0 ? 1 : -1) * Math.max(step, (max - min) / 45);
      commit(cur + delta);
    }, { passive: false });

    rootEl.addEventListener('keydown', (e) => {
      const st = Math.max(step, (max - min) / 45) * (e.shiftKey ? 4 : 1);
      if (e.key === 'ArrowUp' || e.key === 'ArrowRight') { commit(cur + st); e.preventDefault(); }
      else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') { commit(cur - st); e.preventDefault(); }
      else if (e.key === 'Home') { commit(min); e.preventDefault(); }
      else if (e.key === 'End') { commit(max); e.preventDefault(); }
    });

    render();

    return {
      el: rootEl,
      setValue(v, mv = v) {
        const nc = clamp(v, min, max);
        const nm = clamp(mv, min, max);
        const eps = (max - min || 1) * 0.004;
        if (nc === cur && Math.abs(nm - modVal) < eps) return;
        cur = nc;
        modVal = nm;
        render();
      },
      setSlots(activeMask) {
        if (activeMask === lastSlotMask) return;
        lastSlotMask = activeMask;
        slotBtns.forEach((b, idx) => {
          b.classList.toggle('on', !!(activeMask & (1 << idx)));
        });
      },
      setColor(c) {
        rootEl.style.setProperty('--kc', c);
      },
    };
  }

  const api = { makeIcon, setButtonIcon, createKnob };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SynthUI = api;
})(this);
