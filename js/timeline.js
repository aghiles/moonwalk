// Shared timeline: hip-height curves for both bodies over one transposed cycle, then a key lane each.
import { samplePose } from './keys.js';

const SAMPLES = 320;
const LABEL_WIDTH = 72;

export function createTimeline(canvas, palette, onScrub) {
  const context = canvas.getContext('2d');
  const layer = document.createElement('canvas');
  let earth = null;
  let moon = null;
  let time = 0;
  let width = 0;
  let height = 0;
  let ratio = 1;

  function resize() {
    ratio = Math.min(window.devicePixelRatio || 1, 2);
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    canvas.width = layer.width = Math.round(width * ratio);
    canvas.height = layer.height = Math.round(height * ratio);
    if (earth) drawStatic();
  }

  const xAt = (seconds) => LABEL_WIDTH + (width - LABEL_WIDTH - 12) * seconds / moon.duration;

  // O(SAMPLES log keys) per redraw; redrawn only when keys change.
  function curve(ink, keyset, lane) {
    const sample = new Float64Array(3 + 4 * keyset.quatCount);
    const rise = Math.max(moon.high - moon.low, 0.001);
    ink.beginPath();
    for (let step = 0; step <= SAMPLES; step++) {
      const seconds = moon.duration * step / SAMPLES;
      samplePose(keyset, seconds, sample);
      const level = (sample[1] - keyset.low) / rise;
      const x = xAt(seconds);
      const y = lane.top + lane.height - lane.height * level;
      if (step === 0) ink.moveTo(x, y); else ink.lineTo(x, y);
    }
  }

  function diamonds(ink, keyset, lane, color) {
    ink.fillStyle = color;
    for (let cycle = 0; cycle * keyset.duration < moon.duration; cycle++) {
      for (const keyTime of keyset.times) {
        const seconds = cycle * keyset.duration + keyTime;
        if (seconds > moon.duration) break;
        const x = xAt(seconds);
        const y = lane.top + lane.height / 2;
        ink.beginPath();
        ink.moveTo(x, y - 5); ink.lineTo(x + 5, y); ink.lineTo(x, y + 5); ink.lineTo(x - 5, y);
        ink.closePath();
        ink.fill();
      }
    }
  }

  function label(ink, text, lane, color) {
    ink.fillStyle = color;
    ink.font = '600 11px Barlow, sans-serif';
    ink.textBaseline = 'middle';
    ink.fillText(text, 10, lane.top + lane.height / 2);
  }

  function drawStatic() {
    const ink = layer.getContext('2d');
    ink.setTransform(ratio, 0, 0, ratio, 0, 0);
    ink.clearRect(0, 0, width, height);
    const graph = { top: 14, height: height * 0.5 - 18 };
    const earthLane = { top: height * 0.5 + 4, height: height * 0.22 };
    const moonLane = { top: height * 0.75, height: height * 0.22 };
    ink.strokeStyle = palette.line;
    ink.lineWidth = 1;
    const seconds = Math.ceil(moon.duration);
    ink.font = '500 10px "IBM Plex Mono", monospace';
    ink.textBaseline = 'top';
    for (let tick = 0; tick <= seconds; tick++) {
      if (tick > moon.duration) break;
      const x = Math.round(xAt(tick)) + 0.5;
      ink.beginPath(); ink.moveTo(x, graph.top); ink.lineTo(x, height - 2); ink.stroke();
      ink.fillStyle = palette.muted;
      ink.fillText(tick + ' s', x + 3, 1);
    }
    ink.beginPath(); ink.moveTo(LABEL_WIDTH, graph.top + graph.height + 0.5); ink.lineTo(width - 12, graph.top + graph.height + 0.5); ink.stroke();
    ink.lineWidth = 1.5;
    ink.strokeStyle = palette.earth;
    curve(ink, earth, graph); ink.stroke();
    ink.strokeStyle = palette.moon;
    curve(ink, moon, graph); ink.stroke();
    label(ink, 'hip rise', graph, palette.muted);
    diamonds(ink, earth, earthLane, palette.earth);
    diamonds(ink, moon, moonLane, palette.moon);
    label(ink, 'Earth keys', earthLane, palette.earth);
    label(ink, 'Moon keys', moonLane, palette.moon);
  }

  function draw() {
    if (!earth) return;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.drawImage(layer, 0, 0);
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    const x = Math.round(xAt(time)) + 0.5;
    context.strokeStyle = palette.ink;
    context.lineWidth = 1;
    context.beginPath(); context.moveTo(x, 4); context.lineTo(x, height - 2); context.stroke();
    context.fillStyle = palette.ink;
    context.font = '500 10px "IBM Plex Mono", monospace';
    context.textBaseline = 'top';
    context.fillText(time.toFixed(2) + ' s', Math.min(x + 4, width - 44), height - 14);
  }

  function scrubFrom(event) {
    const rect = canvas.getBoundingClientRect();
    const fraction = (event.clientX - rect.left - LABEL_WIDTH) / (width - LABEL_WIDTH - 12);
    onScrub(Math.min(1, Math.max(0, fraction)) * moon.duration);
  }
  let scrubbing = false;
  canvas.addEventListener('pointerdown', (event) => { scrubbing = true; canvas.setPointerCapture(event.pointerId); scrubFrom(event); });
  canvas.addEventListener('pointermove', (event) => { if (scrubbing) scrubFrom(event); });
  canvas.addEventListener('pointerup', () => { scrubbing = false; });
  canvas.addEventListener('pointercancel', () => { scrubbing = false; });
  new ResizeObserver(resize).observe(canvas);

  return {
    setData(earthKeys, moonKeys) { earth = earthKeys; moon = moonKeys; resize(); },
    setTime(seconds) { time = seconds; draw(); },
  };
}
