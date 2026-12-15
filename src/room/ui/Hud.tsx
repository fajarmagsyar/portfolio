"use client";

import { asset } from "@/asset";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ButtonHTMLAttributes, type PointerEvent as ReactPointerEvent } from "react";
import { chordName } from "@/audio/guitar";
import { click } from "@/audio/sfx";
import { profile } from "@/content/data";
import type { StringKey } from "@/content/strings";
import { useLangStore, useT } from "@/state/lang";
import { finderCam, lookFinderCam, resetFinderCam } from "../finderCam";
import { FOCUS_LABEL, useRoom, type FocusId } from "../store";
import { holdCancel, holdMove, holdStart, tap, tapClick } from "../touch";
import { tvBack } from "../tv/program";
import { SidePanel } from "./Panels";
import { TvOverlay } from "./TvOverlay";
import { TvTouch } from "./TvTouch";
import s from "./ui.module.css";

/** Name tag that follows the cursor, or flashes by the finger on a tap. */
function HoverLabel() {
  const t = useT();
  const hover = useRoom((r) => r.hover);
  const tip = useRoom((r) => r.tip);
  const tapTip = useRoom((r) => r.tapTip);
  const input = useRoom((r) => r.input);
  const showTip = tapTip ?? (input === "mouse" ? (tip ?? (hover ? FOCUS_LABEL[hover] : null)) : null);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const move = (e: PointerEvent) => {
      if (ref.current && e.pointerType !== "touch") ref.current.style.transform = `translate(${e.clientX + 16}px, ${e.clientY + 18}px)`;
    };
    window.addEventListener("pointermove", move);
    return () => window.removeEventListener("pointermove", move);
  }, []);
  useEffect(() => {
    const el = ref.current;
    if (!tapTip || !el) return;
    const x = Math.min(Math.max(12, tapTip.x + 16), window.innerWidth - el.offsetWidth - 12);
    const y = Math.min(Math.max(12, tapTip.y + 18), window.innerHeight - el.offsetHeight - 12);
    el.style.transform = `translate(${x}px, ${y}px)`;
  }, [tapTip]);
  const label: StringKey | null = typeof showTip === "string" ? showTip : showTip?.text ?? null;
  const lines = label ? (typeof showTip === "string" ? t(label).split(" — ")[0] : t(label)).split("\n") : [];
  return (
    <div ref={ref} className={s.hover} data-on={!!label} data-tap={!!tapTip} role="status" aria-live="polite">
      {/* a name; and for some things a few lines under it */}
      {lines[0]}
      {lines.slice(1).map((line) => (
        <span key={line} className={s.hoverMore}>
          {line}
        </span>
      ))}
    </div>
  );
}

/** A button that runs on the first tap; long press shows the tooltip only. */
function TipButton({ id, tip, onClick, ...rest }: { id: string; tip: StringKey; onClick: () => void } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...rest}
      onPointerDown={(e) => holdStart(id, tip, e.clientX, e.clientY)}
      onPointerMove={(e) => holdMove(e.clientX, e.clientY)}
      onPointerUp={holdCancel}
      onPointerCancel={holdCancel}
      onPointerLeave={holdCancel}
      onClick={tapClick(id, tip, onClick)}
    />
  );
}

function LangPill() {
  const lang = useLangStore((r) => r.lang);
  const setLang = useLangStore((r) => r.setLang);
  return (
    <div className={s.pill} role="group" aria-label="Bahasa / Language">
      <svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.2">
        <circle cx="8" cy="8" r="6.4" />
        <ellipse cx="8" cy="8" rx="2.8" ry="6.4" />
        <path d="M1.6 8h12.8M2.5 4.8h11M2.5 11.2h11" />
      </svg>
      <TipButton id="lang-id" tip="lang_tip" aria-pressed={lang === "id"} onClick={() => setLang("id")}>
        ID
      </TipButton>
      <TipButton id="lang-en" tip="lang_tip" aria-pressed={lang === "en"} onClick={() => setLang("en")}>
        EN
      </TipButton>
    </div>
  );
}

/** Sound on or off: a speaker, with its waves or crossed out. */
function SoundPill() {
  const t = useT();
  const sound = useRoom((r) => r.sound);
  const setSound = useRoom((r) => r.setSound);
  const label = t(sound ? "sound_turn_off" : "sound_turn_on");
  return (
    <button className={`${s.pill} ${s.iconPill}`} data-on={sound} aria-label={label} title={label} onClick={() => setSound(!sound)}>
      <svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
        <path d="M1.6 6v4h2.6L7.8 13V3L4.2 6z" fill="currentColor" />
        {sound ? <path d="M10.4 5.8a3.2 3.2 0 0 1 0 4.4M12.4 3.8a6 6 0 0 1 0 8.4" /> : <path d="M10.8 6l4 4M14.8 6l-4 4" />}
      </svg>
    </button>
  );
}

type Stop = { label: StringKey; focus: FocusId; frame?: "degree" | "cert" };
const STOPS: Stop[] = [
  { label: "go_experience", focus: "tapes" },
  { label: "go_projects", focus: "cds" },
  { label: "go_education", focus: "frames", frame: "degree" },
  { label: "go_certs", focus: "frames", frame: "cert" },
  { label: "go_skills", focus: "notes" },
  { label: "go_contacts", focus: "cards" },
];

/**
 * The way to the things in the room by name. A line of words on a wide screen; where that does
 * not fit, a button that opens the same words large over the darkened room.
 */
function MainNav() {
  const t = useT();
  const focus = useRoom((r) => r.focus);
  const frameZoom = useRoom((r) => r.frameZoom);
  const setFocus = useRoom((r) => r.setFocus);
  const setFrameZoom = useRoom((r) => r.setFrameZoom);
  const input = useRoom((r) => r.input);
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    // Escape shuts the menu and goes no further, so the view behind it stays where it is
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopImmediatePropagation();
      setOpen(false);
      toggle.current?.focus();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open]);
  return (
    <nav className={s.navBox} data-open={open} aria-label={t("menu")}>
      <button ref={toggle} className={s.menuButton} aria-expanded={open} aria-controls="room-nav" aria-label={t(open ? "close" : "menu")} onClick={() => setOpen(!open)}>
        <svg viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
          <path d={open ? "M4 4l12 12M16 4L4 16" : "M2 5.5h16M2 10h16M2 14.5h16"} />
        </svg>
      </button>
      <ul id="room-nav" className={s.nav} onClick={(e) => e.target === e.currentTarget && setOpen(false)}>
        {STOPS.map((stop) => (
          <li key={stop.label}>
            <button
              className={s.navItem}
              aria-current={focus === stop.focus && (!stop.frame || frameZoom === stop.frame) ? "true" : undefined}
              onClick={() => {
                setOpen(false);
                setFocus(stop.focus);
                if (stop.frame) setFrameZoom(stop.frame);
              }}
            >
              {t(stop.label)}
            </button>
          </li>
        ))}
        {/* on a touch screen the way out to the Lite page lives here, not in the corner where a thumb lands */}
        {input === "touch" && (
          <li>
            <button
              className={`${s.navItem} ${s.navLite}`}
              onClick={() => {
                setOpen(false);
                useRoom.getState().setConfirmLite(true);
              }}
            >
              {t("lite_version")}
            </button>
          </li>
        )}
      </ul>
    </nav>
  );
}

/** The only controls the guitar has outside the room: how it is played, and whether the amp is pushed. */
function GuitarSwitches() {
  const t = useT();
  const mode = useRoom((r) => r.guitarMode);
  const distortion = useRoom((r) => r.distortion);
  const setMode = useRoom((r) => r.setGuitarMode);
  const setDistortion = useRoom((r) => r.setDistortion);
  return (
    <>
      <div className={s.pill} role="group" aria-label="Guitar">
        <TipButton id="guitar-lead" tip="guitar_lead_tip" aria-pressed={mode === "lead"} onClick={() => setMode("lead")}>
          {t("guitar_lead")}
        </TipButton>
        <TipButton id="guitar-rhythm" tip="guitar_rhythm_tip" aria-pressed={mode === "rhythm"} onClick={() => setMode("rhythm")}>
          {t("guitar_rhythm")}
        </TipButton>
      </div>
      <div className={s.pill}>
        <TipButton id="guitar-distortion" tip="guitar_distortion_tip" aria-pressed={distortion} onClick={() => setDistortion(!distortion)}>
          {t("guitar_distortion")}
        </TipButton>
      </div>
    </>
  );
}

/**
 * Rhythm playing: the chords stand round a wheel, as on a game pad's stick. One hand picks
 * the chord (its number on the keyboard, or a click here); the other drags across the strings.
 * The chords are the visitor's to change: a click on the neck refingers the one being held,
 * and the wheel names whatever it has become. A double click here puts a place back as it was.
 */
function ChordWheel() {
  const t = useT();
  const mode = useRoom((r) => r.guitarMode);
  const chords = useRoom((r) => r.chords);
  const slot = useRoom((r) => r.slot);
  const setSlot = useRoom((r) => r.setSlot);
  const resetChord = useRoom((r) => r.resetChord);
  const input = useRoom((r) => r.input);
  const lastTap = useRef({ i: -1, at: 0 });
  if (mode !== "rhythm") return null;
  const n = chords.length;
  const R = 100;
  const at = (i: number, r: number) => {
    const a = ((i + 0.5) / n) * Math.PI * 2 - Math.PI / 2 - Math.PI / n;
    return [Math.cos(a) * r, Math.sin(a) * r] as const;
  };
  const edge = (i: number, r: number) => {
    const a = (i / n) * Math.PI * 2 - Math.PI / 2 - Math.PI / n;
    return `${(Math.cos(a) * r).toFixed(2)} ${(Math.sin(a) * r).toFixed(2)}`;
  };
  const names = chords.map(chordName);
  return (
    <div className={s.wheelBox}>
      <svg className={s.wheel} viewBox="-104 -104 208 208" role="group" aria-label="Chords">
        {names.map((name, i) => {
          const [x, y] = at(i, 70);
          const [kx, ky] = at(i, 91);
          return (
            <g
              key={i}
              className={s.wedge}
              data-on={slot === i}
              onPointerDown={(e) => {
                holdStart(`chord-${i}`, "tip_finger", e.clientX, e.clientY);
                tap(`chord-${i}`, "tip_finger", e.clientX, e.clientY, () => {
                  // on a touch screen a second tap close behind the first is the double-click: back to the chord's own shape
                  const now = performance.now();
                  if (input === "touch" && lastTap.current.i === i && now - lastTap.current.at < 380) {
                    lastTap.current.i = -1;
                    resetChord(i);
                    return;
                  }
                  lastTap.current = { i, at: now };
                  setSlot(i);
                });
              }}
              onPointerMove={(e) => holdMove(e.clientX, e.clientY)}
              onPointerUp={holdCancel}
              onPointerCancel={holdCancel}
              onPointerLeave={holdCancel}
              onDoubleClick={() => {
                if (useRoom.getState().input === "mouse") resetChord(i);
              }}
            >
              <path d={`M ${edge(i, 42)} L ${edge(i, R)} A ${R} ${R} 0 0 1 ${edge(i + 1, R)} L ${edge(i + 1, 42)} A 42 42 0 0 0 ${edge(i, 42)} Z`} />
              <text x={x} y={y + 6} textAnchor="middle" data-long={name.length > 4}>
                {name}
              </text>
              {/* the number keys that pick each chord; a phone has none */}
              {input === "mouse" && (
                <text className={s.wedgeKey} x={kx} y={ky + 3} textAnchor="middle">
                  {i + 1}
                </text>
              )}
            </g>
          );
        })}
        <text className={s.wheelNow} y={10} textAnchor="middle" data-long={names[slot].length > 4}>
          {names[slot]}
        </text>
      </svg>
      <p className={s.wheelHint}>{t(input === "touch" ? "guitar_chord_hint_touch" : "guitar_chord_hint")}</p>
    </div>
  );
}

/** One key of an on-screen pad. Held to move; long press shows tooltip only. */
function PadKey({ id, tip, label, on, off, className }: { id: string; tip: StringKey; label: string; on: () => void; off?: () => void; className?: string }) {
  return (
    <button
      className={`${s.padKey} ${className ?? ""}`}
      onPointerDown={(e: ReactPointerEvent<HTMLButtonElement>) => {
        e.stopPropagation();
        holdStart(id, tip, e.clientX, e.clientY);
        tap(id, tip, e.clientX, e.clientY, () => {
          e.currentTarget.setPointerCapture(e.pointerId);
          on();
        });
      }}
      onPointerMove={(e) => holdMove(e.clientX, e.clientY)}
      onPointerUp={(e: ReactPointerEvent<HTMLButtonElement>) => {
        e.stopPropagation();
        holdCancel();
        off?.();
      }}
      onPointerCancel={() => {
        holdCancel();
        off?.();
      }}
      onLostPointerCapture={() => {
        holdCancel();
        off?.();
      }}
    >
      {label}
    </button>
  );
}

/**
 * What the eye sees at the Canonet's viewfinder besides the room: the dark of the finder
 * round a bright window, the frame lines that show what the film will take, and the pale
 * patch in the middle that a rangefinder focuses by.
 */
function Viewfinder() {
  const t = useT();
  const [fired, setFired] = useState(0);
  const input = useRoom((r) => r.input);
  const press = useRef<{ x: number; y: number; moved: boolean } | null>(null);

  // W A S D (or the arrows) walk; Q and E go down and up
  useEffect(() => {
    resetFinderCam();
    const walk = new Set(["KeyW", "KeyA", "KeyS", "KeyD", "KeyQ", "KeyE", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]);
    const down = (e: KeyboardEvent) => {
      if (!walk.has(e.code)) return;
      e.preventDefault();
      finderCam.keys.add(e.code);
    };
    const up = (e: KeyboardEvent) => finderCam.keys.delete(e.code);
    const clear = () => finderCam.keys.clear();
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", clear);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", clear);
      resetFinderCam();
    };
  }, []);

  const shoot = () => {
    click(0.5);
    setTimeout(() => click(0.9), 70);
    useRoom.getState().pressShutter();
    setFired((n) => n + 1);
  };

  return (
    // The mouse looks about while its button is held; a press that does not move is the
    // shutter, and the picture goes on the first page of the album.
    <div
      className={s.finder}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        // a tap first says what the finder does; the next one looks or shoots
        if (!tap("finder", "finder_touch", e.clientX, e.clientY, () => {})) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        press.current = { x: e.clientX, y: e.clientY, moved: false };
      }}
      onPointerMove={(e) => {
        const p = press.current;
        if (!p) return;
        const dx = e.clientX - p.x;
        const dy = e.clientY - p.y;
        if (!p.moved && Math.hypot(dx, dy) < 4) return;
        p.moved = true;
        lookFinderCam(dx, dy);
        p.x = e.clientX;
        p.y = e.clientY;
      }}
      onPointerUp={() => {
        const p = press.current;
        press.current = null;
        if (p && !p.moved) shoot();
      }}
      onPointerCancel={() => {
        press.current = null;
      }}
    >
      <div className={s.finderWindow}>
        <svg viewBox="0 0 300 200" preserveAspectRatio="none" aria-hidden="true">
          {/* the bright-line frame: broken at the middle of each side, as they are */}
          <path d="M 34 44 V 28 H 124 M 176 28 H 266 V 44 M 266 156 V 172 H 176 M 124 172 H 34 V 156 M 34 76 V 124 M 266 76 V 124" />
          {/* where the frame moves to for something close */}
          <path d="M 46 40 H 62 M 46 40 V 52" className={s.finderFaint} />
          {/* the rangefinder patch */}
          <rect x="135" y="88" width="30" height="24" rx="2" className={s.finderPatch} />
        </svg>
        {/* the shutter crossing the frame: one blink for each picture */}
        {fired > 0 && <i key={fired} className={s.finderBlink} />}
      </div>
      {/* and a word that it has been kept */}
      {fired > 0 && (
        <p key={fired} className={s.finderSaved} role="status">
          {t("shot_saved")}
        </p>
      )}
      {input === "touch" && (
        <div className={s.pad} aria-label={t("finder_touch")}>
          <div className={s.padKeys}>
            <PadKey id="finder-up" tip="finder_touch" className={s.padUp} label="▲" on={() => finderCam.keys.add("KeyE")} off={() => finderCam.keys.delete("KeyE")} />
            <PadKey id="finder-left" tip="finder_touch" className={s.padLeft} label="◀" on={() => finderCam.keys.add("KeyA")} off={() => finderCam.keys.delete("KeyA")} />
            <PadKey id="finder-down" tip="finder_touch" className={s.padDown} label="▼" on={() => finderCam.keys.add("KeyQ")} off={() => finderCam.keys.delete("KeyQ")} />
            <PadKey id="finder-right" tip="finder_touch" className={s.padRight} label="▶" on={() => finderCam.keys.add("KeyD")} off={() => finderCam.keys.delete("KeyD")} />
          </div>
          <div className={s.padActions}>
            <PadKey id="finder-walk" tip="finder_touch" label={t("walk")} on={() => finderCam.keys.add("KeyW")} off={() => finderCam.keys.delete("KeyW")} />
            <PadKey id="finder-shutter" tip="finder_touch" className={s.padShutter} label={t("shutter")} on={shoot} />
          </div>
        </div>
      )}
    </div>
  );
}

/** Asks before leaving the room for the Lite page; raised by the Bauhaus poster and the Lite button. */
function LiteConfirm() {
  const t = useT();
  const router = useRouter();
  const open = useRoom((r) => r.confirmLite);
  const setOpen = useRoom((r) => r.setConfirmLite);
  const yes = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (open) yes.current?.focus();
  }, [open]);
  if (!open) return null;
  return (
    <div className={s.confirmBackdrop} onPointerDown={(e) => e.target === e.currentTarget && setOpen(false)}>
      <div className={s.confirm} role="alertdialog" aria-modal="true" aria-labelledby="lite-confirm-title" aria-describedby="lite-confirm-body">
        <h2 id="lite-confirm-title">{t("lite_confirm")}</h2>
        <p id="lite-confirm-body">{t("lite_confirm_body")}</p>
        <div className={s.confirmActions}>
          <button onClick={() => setOpen(false)}>{t("lite_confirm_no")}</button>
          <button
            ref={yes}
            className={s.confirmYes}
            onClick={() => {
              setOpen(false);
              router.push("/lite");
            }}
          >
            {t("lite_confirm_yes")}
          </button>
        </div>
      </div>
    </div>
  );
}

const HINT_SEEN = "room-hint-seen";

/**
 * A first visit says how the room works, a moment after the visitor is in, and stops saying
 * it once they have opened something. Each kind of input gets its own words.
 */
function LookHint() {
  const t = useT();
  const focus = useRoom((r) => r.focus);
  const input = useRoom((r) => r.input);
  const [seen, setSeen] = useState(() => {
    try {
      return localStorage.getItem(HINT_SEEN) === "1";
    } catch {
      return false;
    }
  });
  useEffect(() => {
    if (focus === null || seen) return;
    try {
      localStorage.setItem(HINT_SEEN, "1");
    } catch {}
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSeen(true);
  }, [focus, seen]);
  if (seen || focus !== null) return null;
  return (
    <p className={s.lookHint} role="status">
      {t(input === "touch" ? "hint_look_touch" : "hint_look")}
    </p>
  );
}

/** Everything drawn over the 3D room. Before the visitor has entered, that is only the name. */
export function Hud() {
  const t = useT();
  const booted = useRoom((r) => r.booted);
  const focus = useRoom((r) => r.focus);
  const zoomed = useRoom((r) => r.zoomed !== null);
  const input = useRoom((r) => r.input);
  const setFocus = useRoom((r) => r.setFocus);
  const finder = useRoom((r) => r.finder);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // the Lite question is answered (or dismissed) before anything else
      if (e.key === "Escape" && useRoom.getState().confirmLite) return useRoom.getState().setConfirmLite(false);
      // close in on a photo, Escape steps back to the open album first
      if (e.key === "Escape" && useRoom.getState().zoomed !== null) return useRoom.getState().setZoomed(null);
      if (e.key === "Escape" && useRoom.getState().frameZoom !== null) return setFocus(null);
      // from the viewfinder, Escape takes the eye away from the camera first
      if (e.key === "Escape" && useRoom.getState().finder) return useRoom.getState().setFinder(false);
      // a CD that is out goes back in its place before the view leaves the shelf
      if (e.key === "Escape" && useRoom.getState().focus === "cds" && useRoom.getState().selectedCd) return useRoom.getState().selectCd(null);
      // the TV handles its own Escape (it has screens to back out of first)
      if (e.key === "Escape" && useRoom.getState().focus && useRoom.getState().focus !== "tv") setFocus(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setFocus]);

  return (
    <div className={s.hud}>
      <header className={s.top}>
        <button className={s.brand} onClick={() => setFocus(null)}>
          {/* eslint-disable-next-line @next/next/no-img-element -- a small fixed mark */}
          <img className={s.mark} src={asset("/logo.png")} alt="" />
          {profile.name}
        </button>
        {/* at the viewfinder the whole screen belongs to the camera */}
        {booted && !finder && <MainNav />}
      </header>

      <HoverLabel />
      <LiteConfirm />
      {booted && !finder && <LookHint />}

      {focus === "tv" && <TvOverlay />}
      {focus === "tv" && booted && input === "touch" && <TvTouch />}
      {focus === "guitar" && <ChordWheel />}
      {focus === "canonet" && finder && <Viewfinder />}
      {focus && focus !== "tv" && focus !== "tapes" && focus !== "cd" && focus !== "cds" && focus !== "saturn" && focus !== "guitar" && focus !== "cards" && focus !== "dice" && focus !== "receipt" && focus !== "clock" && focus !== "album" && focus !== "canonet" && focus !== "portrait" && focus !== "frames" && focus !== "notes" && focus !== "bauhaus" && !zoomed && <SidePanel key={focus} focus={focus} />}

      <footer className={s.foot}>
        {!booted ? (
          <span />
        ) : focus ? (
          <button className={s.leave} onClick={() => (focus === "tv" ? tvBack() : finder ? useRoom.getState().setFinder(false) : zoomed ? useRoom.getState().setZoomed(null) : setFocus(null))}>
            {t("back")} {input === "mouse" && <kbd>Esc</kbd>}
          </button>
        ) : (
          <span />
        )}
        <div className={s.pills}>
          {focus === "guitar" && <GuitarSwitches />}
          {(focus === "tapes" || focus === "cds") && (
            <div className={s.pill} role="group" aria-label={t("rack")}>
              <TipButton id="rack-tapes" tip="rack_tapes_tip" aria-pressed={focus === "tapes"} onClick={() => setFocus("tapes")}>
                {t("rack_tapes")}
              </TipButton>
              <TipButton id="rack-cds" tip="rack_cds_tip" aria-pressed={focus === "cds"} onClick={() => setFocus("cds")}>
                {t("rack_cds")}
              </TipButton>
            </div>
          )}
          {booted && <SoundPill />}
          <LangPill />
          {/* while the guitar is being played the corner belongs to its two switches */}
          {focus !== "guitar" && input !== "touch" && (
            <button className={`${s.pill} ${s.litePill}`} data-away={focus !== null} title={t("lite_tip")} onClick={() => useRoom.getState().setConfirmLite(true)}>
              <svg viewBox="0 0 12 12" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.2">
                <rect x="1.6" y="0.6" width="8.8" height="10.8" rx="1" />
                <path d="M3.8 3.6h4.4M3.8 6h4.4M3.8 8.4h2.6" />
              </svg>
              {t("lite_version")}
            </button>
          )}
        </div>
      </footer>
    </div>
  );
}

