"use client";

import { useEffect, useRef, useState } from "react";
import { useLangStore, useT } from "@/state/lang";
import type { StringKey } from "@/content/strings";
import { frontApp, frontRect, frontScrolls, osHolding, osOverFront, type App } from "../tv/os";
import { tvLink, tvPointer, tvPointerOut, tvWheel, TV_H, TV_W } from "../tv/program";
import s from "./ui.module.css";

/**
 * The computer on a touch screen. On a phone the tube is a few centimetres across and a
 * finger covers a third of its icons, so here the same picture is laid flat over the room,
 * as wide as the screen allows, and worked directly by the finger: a tap is a click, a drag
 * moves what it takes hold of (a window, an icon, the paint brush), and a drag over nothing
 * scrolls the document in front. Under it are the keys the programs need and a phone has
 * not got: arrows and buttons for the games, and the phone's own keyboard for typing.
 */
export function TvTouch() {
  const t = useT();
  const frame = useRef<HTMLDivElement>(null);
  const screen = useRef<HTMLCanvasElement>(null);
  const [app, setApp] = useState<App | null>(null);
  const [live, setLive] = useState(false);
  const [scrolls, setScrolls] = useState(false);
  const [zoomed, setZoomed] = useState(false);

  // the picture is copied across every frame, and the controls follow the program in front
  useEffect(() => {
    let raf = 0;
    const step = () => {
      const src = tvLink.canvas;
      const ctx = screen.current?.getContext("2d");
      if (src && ctx) ctx.drawImage(src, 0, 0);
      setApp(frontApp());
      setLive(tvLink.live);
      setScrolls(frontScrolls());
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, []);

  // The type on a 800-pixel desktop is too small to read at the width of a phone, so the
  // picture can be pinched up to three times larger, and moved about while it is.
  const view = useRef({ z: 1, x: 0, y: 0 });
  const place = (z: number, x: number, y: number, ease = false) => {
    const f = frame.current;
    const c = screen.current;
    if (!f || !c) return;
    const w = f.clientWidth;
    const h = f.clientHeight;
    z = Math.min(3, Math.max(1, z));
    // the picture always covers the frame: no empty edge shows past it
    x = Math.min(0, Math.max(w - w * z, x));
    y = Math.min(0, Math.max(h - h * z, y));
    view.current = { z, x, y };
    c.style.transition = ease ? "transform 0.28s ease-out" : "none";
    c.style.transform = `translate(${x}px, ${y}px) scale(${z})`;
    setZoomed(z > 1.02);
  };
  // turning the phone changes the frame's size: start again from the whole screen
  useEffect(() => {
    const reset = () => place(1, 0, 0);
    window.addEventListener("resize", reset);
    return () => window.removeEventListener("resize", reset);
  }, []);
  /**
   * In to the front window, as large as it goes with whole lines still showing (its width
   * across the frame, its top at the top), or back out to the whole screen.
   */
  const toggleZoom = () => {
    const f = frame.current;
    if (!f) return;
    if (view.current.z > 1.02) return place(1, 0, 0, true);
    const r = frontRect() ?? {
      x: TV_W / 4,
      y: TV_H / 4,
      w: TV_W / 2,
      h: TV_H / 2,
    };
    const z = Math.min(3, Math.max(1.5, TV_W / (r.w + 12)));
    const k = f.clientWidth / TV_W;
    place(z, -(r.x - 6) * k * z, -(r.y - 4) * k * z, true);
  };

  const fingers = useRef(new Map<number, { x: number; y: number }>());
  /** what the one finger on the glass is doing: working the desktop, scrolling a page, or moving the zoomed picture */
  const press = useRef<null | {
    id: number;
    mode: "os" | "scroll" | "pan" | "none";
    x: number;
    y: number;
  }>(null);
  const pinch = useRef<null | {
    gap: number;
    z: number;
    px: number;
    py: number;
  }>(null);
  /** a point on the screen, in picture pixels */
  const at = (cx: number, cy: number) => {
    const r = screen.current!.getBoundingClientRect();
    return [((cx - r.left) / r.width) * TV_W, ((cy - r.top) / r.height) * TV_H] as const;
  };
  /** the same as u, v across the picture (v upwards, as the glass gives it) */
  const uv = (cx: number, cy: number) => {
    const [x, y] = at(cx, cy);
    return [Math.min(1, Math.max(0, x / TV_W)), 1 - Math.min(1, Math.max(0, y / TV_H))] as const;
  };
  const lang = () => useLangStore.getState().lang;
  const spread = () => {
    const [a, b] = [...fingers.current.values()];
    return {
      gap: Math.hypot(a.x - b.x, a.y - b.y),
      mx: (a.x + b.x) / 2,
      my: (a.y + b.y) / 2,
    };
  };

  return (
    <div className={s.tvTouch} data-live={live}>
      <div
        ref={frame}
        className={s.tvTouchFrame}
        onPointerDown={(e) => {
          if (!tvLink.live) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
          if (fingers.current.size === 2) {
            // a second finger makes it a pinch: whatever the first had hold of is let go
            if (press.current?.mode === "os") tvPointerOut();
            press.current = null;
            const { gap, mx, my } = spread();
            const r = frame.current!.getBoundingClientRect();
            const v = view.current;
            pinch.current = {
              gap,
              z: v.z,
              px: (mx - r.left - v.x) / v.z,
              py: (my - r.top - v.y) / v.z,
            };
            return;
          }
          if (fingers.current.size > 2 || press.current) return;
          const [u, v] = uv(e.clientX, e.clientY);
          tvPointer(u, v, "move", lang());
          tvPointer(u, v, "down", lang());
          const held = osHolding();
          const zoomedIn = view.current.z > 1.02;
          let mode: "os" | "scroll" | "pan" | "none" = "none";
          if (held === "marquee" && zoomedIn) {
            // zoomed in, a drag over the bare desktop moves the picture rather than drawing a box
            tvPointerOut();
            mode = "pan";
          } else if (held) mode = "os";
          else if (frontScrolls() && osOverFront(...at(e.clientX, e.clientY))) mode = "scroll";
          else if (zoomedIn) mode = "pan";
          press.current = { id: e.pointerId, mode, x: e.clientX, y: e.clientY };
        }}
        onPointerMove={(e) => {
          const f = fingers.current.get(e.pointerId);
          if (!f) return;
          f.x = e.clientX;
          f.y = e.clientY;
          const pin = pinch.current;
          if (pin && fingers.current.size >= 2) {
            const { gap, mx, my } = spread();
            const r = frame.current!.getBoundingClientRect();
            const z = Math.min(3, Math.max(1, (pin.z * gap) / pin.gap));
            // the point that was between the fingers stays between them
            place(z, mx - r.left - pin.px * z, my - r.top - pin.py * z);
            return;
          }
          const p = press.current;
          if (!p || p.id !== e.pointerId) return;
          const dx = e.clientX - p.x;
          const dy = e.clientY - p.y;
          if (p.mode === "scroll") {
            // the page follows the finger: screen pixels to picture pixels, and the wheel's own scale undone
            const scale = TV_H / screen.current!.getBoundingClientRect().height;
            tvWheel((-dy * scale) / 0.6);
          } else if (p.mode === "pan") {
            const v = view.current;
            place(v.z, v.x + dx, v.y + dy);
          } else if (p.mode === "os") {
            const [u, v] = uv(e.clientX, e.clientY);
            tvPointer(u, v, "move", lang());
          }
          p.x = e.clientX;
          p.y = e.clientY;
        }}
        onPointerUp={(e) => {
          fingers.current.delete(e.pointerId);
          if (pinch.current) {
            if (fingers.current.size < 2) pinch.current = null;
            return;
          }
          const p = press.current;
          if (!p || p.id !== e.pointerId) return;
          press.current = null;
          const [u, v] = uv(e.clientX, e.clientY);
          tvPointer(u, v, "up", lang());
          // a finger leaves no pointer behind on the glass
          tvPointerOut();
        }}
        onPointerCancel={(e) => {
          fingers.current.delete(e.pointerId);
          if (fingers.current.size < 2) pinch.current = null;
          press.current = null;
          tvPointerOut();
        }}
      >
        <canvas ref={screen} className={s.tvTouchScreen} width={TV_W} height={TV_H} aria-hidden="true" />
      </div>
      {live && <TvKeys app={app} scrolls={scrolls} zoomed={zoomed} onZoom={toggleZoom} t={t} />}
    </div>
  );
}

/** Sends a key to the computer as if it had been typed. */
function key(type: "keydown" | "keyup", k: string) {
  window.dispatchEvent(
    new KeyboardEvent(type, {
      key: k,
      code: k === " " ? "Space" : k.startsWith("Arrow") ? k : "",
      bubbles: true,
      cancelable: true,
    }),
  );
}
function typeKey(k: string) {
  key("keydown", k);
  key("keyup", k);
}

/** The keys under the screen: what the program in front needs, and the keyboard. */
function TvKeys({ app, scrolls, zoomed, onZoom, t }: { app: App | null; scrolls: boolean; zoomed: boolean; onZoom: () => void; t: (k: StringKey) => string }) {
  const field = useRef<HTMLInputElement>(null);
  const before = useRef("");
  const [typing, setTyping] = useState(false);

  // The phone's keyboard types into a hidden field. Some keyboards (Android's, mostly) do not
  // say which key was pressed, only how the text changed, so the change is what is sent:
  // whatever was taken away as Backspaces, whatever was added as the keys that make it.
  const onInput = () => {
    const el = field.current;
    if (!el) return;
    const was = before.current;
    const now = el.value;
    let same = 0;
    while (same < was.length && same < now.length && was[same] === now[same]) same++;
    for (let i = same; i < was.length; i++) typeKey("Backspace");
    for (const ch of now.slice(same)) typeKey(ch === "\n" ? "Enter" : ch);
    before.current = now;
  };

  const game = app === "snake" || app === "galaga";
  return (
    <div className={s.tvKeys}>
      <input
        ref={field}
        className={s.tvField}
        aria-label={t("tv_keyboard")}
        autoComplete="off"
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="enter"
        onInput={onInput}
        onKeyDown={(e) => {
          // a real key was already sent to the computer on its way here; Enter starts the field afresh
          if (e.key === "Enter") {
            e.currentTarget.value = "";
            before.current = "";
          }
        }}
        onFocus={() => setTyping(true)}
        onBlur={() => {
          setTyping(false);
          if (field.current) field.current.value = "";
          before.current = "";
        }}
      />
      {app === "snake" && (
        <div className={s.padKeys}>
          <HoldKey k="ArrowUp" label="▲" className={s.padUp} />
          <HoldKey k="ArrowLeft" label="◀" className={s.padLeft} />
          <HoldKey k="ArrowDown" label="▼" className={s.padDown} />
          <HoldKey k="ArrowRight" label="▶" className={s.padRight} />
        </div>
      )}
      {app === "galaga" && (
        <div className={s.tvKeyRow}>
          <HoldKey k="ArrowLeft" label="◀" />
          <HoldKey k="ArrowRight" label="▶" />
        </div>
      )}
      {!game && <p className={s.tvHint}>{t("tv_pad_hint")}</p>}
      <div className={s.tvKeyRow}>
        {game && <HoldKey k="Enter" label={t("tv_start")} />}
        {app === "galaga" && <HoldKey k=" " label={t("tv_fire")} className={s.padShutter} />}
        {app === "mines" && <HoldKey k="f" label={t("tv_flag")} />}
        {scrolls && (
          <>
            <HoldKey k="PageUp" label="▲" />
            <HoldKey k="PageDown" label="▼" />
          </>
        )}
        {
          <button className={s.padKey} aria-pressed={zoomed} aria-label={t("tv_zoom")} onClick={onZoom}>
            <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
              <circle cx="8.5" cy="8.5" r="5.5" />
              <path d={zoomed ? "M6 8.5h5M14.5 14.5l3.5 3.5" : "M6 8.5h5M8.5 6v5M14.5 14.5l3.5 3.5"} />
            </svg>
          </button>
        }
        {!game && (
          <button
            className={s.padKey}
            aria-pressed={typing}
            onPointerDown={(e) => {
              // keeps the field focused when it already is; the click below does the opening
              e.preventDefault();
            }}
            onClick={() => {
              if (typing) field.current?.blur();
              else field.current?.focus();
            }}
          >
            ⌨ {t("tv_keyboard")}
          </button>
        )}
      </div>
    </div>
  );
}

/** A key held down for as long as the finger is on it, as the games read them. */
function HoldKey({ k, label, className }: { k: string; label: string; className?: string }) {
  const down = useRef(false);
  const lift = () => {
    if (!down.current) return;
    down.current = false;
    key("keyup", k);
  };
  return (
    <button
      className={`${s.padKey} ${className ?? ""}`}
      onPointerDown={(e) => {
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        down.current = true;
        key("keydown", k);
      }}
      onPointerUp={lift}
      onPointerCancel={lift}
      onLostPointerCapture={lift}
      onContextMenu={(e) => e.preventDefault()}
    >
      {label}
    </button>
  );
}
