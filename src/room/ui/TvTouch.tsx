"use client";

import { useEffect, useRef, useState } from "react";
import { useT } from "@/state/lang";
import type { StringKey } from "@/content/strings";
import { frontApp, frontRect, frontScrolls, type App } from "../tv/os";
import { tvLink, tvZoom, zoomTv, TV_H, TV_W } from "../tv/program";
import s from "./ui.module.css";

/**
 * The computer's controls on a touch screen. The picture stays on the tube in the room, and is
 * worked there by the finger (objects/TvScreen.tsx): a tap is a click, a drag moves what it
 * takes hold of or scrolls the page, two fingers lean in to the tube. Here, over the room, are
 * the keys the programs need and a phone has not got: arrows and buttons for the games, the
 * phone's own keyboard for typing, and a key to lean in to the window in front and back.
 */
export function TvTouch() {
  const t = useT();
  const [app, setApp] = useState<App | null>(null);
  const [live, setLive] = useState(false);
  const [scrolls, setScrolls] = useState(false);
  const [zoomed, setZoomed] = useState(false);

  // the keys follow the program in front, and whether the view is leaning in
  useEffect(() => {
    let raf = 0;
    const step = () => {
      setApp(frontApp());
      setLive(tvLink.live);
      setScrolls(frontScrolls());
      setZoomed(tvZoom.z > 1.02);
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, []);

  /**
   * In to the front window, as close as it goes with whole lines still showing (its width
   * across the screen), or back out to the whole tube.
   */
  const toggleZoom = () => {
    if (tvZoom.z > 1.02) return zoomTv(1);
    const r = frontRect() ?? { x: TV_W / 4, y: TV_H / 4, w: TV_W / 2, h: TV_H / 2 };
    const z = Math.min(3, Math.max(1.5, TV_W / (r.w + 16)));
    // the window's middle across, and down towards its top so the start of the page is in view
    const cy = r.y + Math.min(r.h / 2, TV_H / z / 2);
    zoomTv(z, (r.x + r.w / 2) / TV_W, 1 - cy / TV_H);
  };

  if (!live) return null;
  return <TvKeys app={app} scrolls={scrolls} zoomed={zoomed} onZoom={toggleZoom} t={t} />;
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
