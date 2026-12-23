"use client";

import { useEffect, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { DEBUG_PERF, usePerf, type Flags } from "./perf";
import { useRoom } from "./store";

/**
 * Steps down, one at a time, from the room as it is meant to be seen. The cheapest losses come
 * first: the soft focus (eight more looks at every pixel), then fewer pixels, then the bloom.
 * The grade, tone mapping, grain and vignette are never touched: they are the room's look, and
 * cost little.
 */
const LEVELS: { flags: Partial<Flags>; res: number }[] = [
  { flags: {}, res: 1 },
  { flags: { soft: false }, res: 1 },
  { flags: { soft: false }, res: 0.75 },
  { flags: { soft: false, bloom: false }, res: 0.75 },
  { flags: { soft: false, bloom: false }, res: 0.6 },
];

/** Below this many frames a second, the next level down is taken. */
const SLOW_FPS = 45;
/** Time for the room to settle (shaders compiling, textures uploading) before it is judged, and after each change. */
const SETTLE_MS = 3500;
/** How long each judgement watches for. */
const WATCH_MS = 2500;
/** The pause between one reading and the next while all is well. Watching costs a number pushed to a list each frame. */
const AGAIN_MS = 4000;
const KEY = "room-quality";

function apply(level: number) {
  const { flags, res } = LEVELS[level];
  usePerf.setState((s) => ({ flags: { ...s.flags, ...flags }, resScale: res }));
}

/**
 * Keeps a slow phone or laptop smooth. Once the visitor is in, it reads the frame rate every few
 * seconds; when two readings in a row are under SLOW_FPS it takes the next level down, lets the
 * room settle, and goes on reading. It never steps back up, so the picture does not keep changing. The level it settles on is
 * remembered, so the next visit starts there. With ?debugperformance=1 the switches are left to
 * the panel.
 */
export function AutoQuality() {
  const booted = useRoom((r) => r.booted);
  const level = useRef(0);
  // the time between frames, collected while watching
  const gaps = useRef<number[] | null>(null);
  const last = useRef(0);

  // a device that was slow last time starts where it ended up
  useEffect(() => {
    if (DEBUG_PERF) return;
    let saved = 0;
    try {
      saved = Number(localStorage.getItem(KEY)) || 0;
    } catch {}
    level.current = Math.min(LEVELS.length - 1, Math.max(0, saved));
    if (level.current > 0) apply(level.current);
  }, []);

  useEffect(() => {
    if (DEBUG_PERF || !booted || level.current >= LEVELS.length - 1) return;
    let timer = 0;
    let strikes = 0;
    const watch = () => {
      // a tab in the background does not draw: wait until it is looked at again
      if (document.hidden) {
        timer = window.setTimeout(watch, 1000);
        return;
      }
      gaps.current = [];
      last.current = 0;
      timer = window.setTimeout(judge, WATCH_MS);
    };
    const judge = () => {
      const g = gaps.current ?? [];
      gaps.current = null;
      if (document.hidden) {
        timer = window.setTimeout(watch, 1000);
        return;
      }
      // Frames a second as the eye sees them: the average, not the median, since a struggling
      // device alternates quick frames with long ones. Only the slowest twentieth of the gaps is
      // left out, so that one stall (a texture uploading) does not count against it. So few frames
      // that there is nothing to average is slow in itself.
      const sorted = [...g].sort((a, b) => a - b);
      const kept = sorted.slice(0, Math.max(1, Math.ceil(sorted.length * 0.95)));
      const fps = g.length < 10 ? (g.length * 1000) / WATCH_MS : (kept.length * 1000) / kept.reduce((a, b) => a + b, 0);
      // a moment of slowness (a camera move, a texture going up) is not a slow device: it takes two readings in a row
      strikes = fps < SLOW_FPS ? strikes + 1 : 0;
      if (strikes < 2) {
        timer = window.setTimeout(watch, AGAIN_MS);
        return;
      }
      strikes = 0;
      level.current++;
      apply(level.current);
      try {
        localStorage.setItem(KEY, String(level.current));
      } catch {}
      // at the bottom there is nothing more to give up: stop watching
      if (level.current < LEVELS.length - 1) timer = window.setTimeout(watch, SETTLE_MS);
    };
    timer = window.setTimeout(watch, SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, [booted]);

  useFrame(() => {
    const g = gaps.current;
    if (!g) return;
    const now = performance.now();
    if (last.current) g.push(now - last.current);
    last.current = now;
  });

  return null;
}
