"use client";

/* eslint-disable react-hooks/immutability -- three.js textures and uniforms are mutable by design */

import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";
import { RectAreaLightUniformsLib } from "three/addons/lights/RectAreaLightUniformsLib.js";
import { blip } from "@/audio/sfx";
import { hint } from "../hint";
import { enterAnswer, enterPoint } from "../tv/program";
import { useLang, useLangStore } from "@/state/lang";
import { useRoom } from "../store";
import { holdCancel, holdMove, holdStart, tap, touch } from "../touch";
import { useFonts } from "../textures";
import { BOOT_TIME, drawTv, tvKey, tvLink, tvPointer, tvPointerOut, tvShow, tvWheel, tvZoom, zoomTv, TV_H, TV_W, type TvMode } from "../tv/program";
import { frontScrolls, osHolding, osOverFront } from "../tv/os";

// The picture area of Television_01, in the model's own space: the opening in the bezel.
// The glass behind it is a bulged 10 x 10 grid; the picture is drawn on those very faces.
export const TUBE = { x0: -0.2492, x1: 0.1184, y0: 0.1193, y1: 0.3991, z: 0.1924 };

// area lights need their lookup tables in place before the first frame
RectAreaLightUniformsLib.init();

/** How brightly the picture lights the room. */
const GLOW = 62;
// A picture tube's white is cold, far colder than the lamp beside it; without this the cyan of the
// picture lands on the desk as green once the lamplight is mixed in.
const WHITE = [0.6, 0.9, 1.25];

/**
 * The light of the picture: a panel the size of the tube, lying on the glass, so what it throws is
 * as wide and soft as the light of a real screen. Its colour is the average of whatever is being
 * shown, read off the picture a few times a second: a black screen gives no light.
 */
function TvGlow({ canvas }: { canvas: HTMLCanvasElement }) {
  const light = useRef<THREE.RectAreaLight>(null);
  const { small, target } = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = 16;
    c.height = 12;
    const small = c.getContext("2d", { willReadFrequently: true })!;
    small.imageSmoothingQuality = "high";
    return { small, target: new THREE.Color(0, 0, 0) };
  }, []);
  const last = useRef(-1);
  useFrame(({ clock }, dt) => {
    const l = light.current;
    if (!l) return;
    const t = clock.elapsedTime;
    if (t - last.current > 0.15) {
      last.current = t;
      const { width, height } = small.canvas;
      small.drawImage(canvas, 0, 0, width, height);
      const px = small.getImageData(0, 0, width, height).data;
      let r = 0;
      let g = 0;
      let b = 0;
      // light adds up in linear values, not in the picture's own
      for (let i = 0; i < px.length; i += 4) {
        r += toLinear(px[i]);
        g += toLinear(px[i + 1]);
        b += toLinear(px[i + 2]);
      }
      const n = px.length / 4;
      target.setRGB((r / n) * WHITE[0], (g / n) * WHITE[1], (b / n) * WHITE[2]);
    }
    l.color.lerp(target, 1 - Math.exp(-dt * 10));
    // the tube is never perfectly steady
    l.intensity = GLOW * (1 + Math.sin(t * 9) * 0.015 + Math.sin(t * 2.3) * 0.03);
  });
  // an area light shines along its own -z, so it is turned round to face the room
  return (
    <rectAreaLight
      ref={light}
      position={[(TUBE.x0 + TUBE.x1) / 2, (TUBE.y0 + TUBE.y1) / 2, TUBE.z]}
      rotation={[0, Math.PI, 0]}
      width={TUBE.x1 - TUBE.x0}
      height={TUBE.y1 - TUBE.y0}
      color="#000"
      intensity={GLOW}
    />
  );
}

/** An 8-bit sRGB channel as linear light, 0-1. */
const toLinear = (v: number) => Math.pow(v / 255, 2.2);

/** Picks the tube's glass faces out of the TV mesh and gives them picture coordinates. */
function glassGeometry(scene: THREE.Object3D) {
  let src: THREE.BufferGeometry | null = null;
  scene.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && !src) src = m.geometry;
  });
  const out = new THREE.BufferGeometry();
  const geo = src as THREE.BufferGeometry | null;
  if (!geo?.index) return out;
  const pos = geo.attributes.position;
  const nor = geo.attributes.normal;
  const onGlass = (i: number) =>
    nor.getZ(i) > 0.95 && pos.getX(i) > -0.258 && pos.getX(i) < 0.127 && pos.getY(i) > 0.1136 && pos.getY(i) < 0.4047 && pos.getZ(i) > 0.167 && pos.getZ(i) < 0.1935;
  const p: number[] = [];
  const n: number[] = [];
  const uv: number[] = [];
  for (let t = 0; t < geo.index.count; t += 3) {
    const tri = [geo.index.getX(t), geo.index.getX(t + 1), geo.index.getX(t + 2)];
    if (!tri.every(onGlass)) continue;
    for (const i of tri) {
      p.push(pos.getX(i), pos.getY(i), pos.getZ(i) + 0.0004);
      n.push(nor.getX(i), nor.getY(i), nor.getZ(i));
      uv.push((pos.getX(i) - TUBE.x0) / (TUBE.x1 - TUBE.x0), (pos.getY(i) - TUBE.y0) / (TUBE.y1 - TUBE.y0));
    }
  }
  out.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
  out.setAttribute("normal", new THREE.Float32BufferAttribute(n, 3));
  out.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  return out;
}

const vert = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vView;
  void main() {
    vUv = uv;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vNormal = normalMatrix * normal;
    vView = -mv.xyz;
    gl_Position = projectionMatrix * mv;
  }
`;

/** A cathode-ray tube: scanlines, a phosphor mask, soft colour fringes, a dark rim, and a faint glare on the glass. */
const frag = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uTime;
  uniform float uSince;   // seconds since the picture last changed
  uniform float uLines;   // scanlines down the picture
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vView;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

  vec3 tube(vec2 uv) {
    if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return vec3(0.0);
    return texture2D(uMap, uv).rgb;
  }

  void main() {
    // the electron gun overshoots a little towards the corners
    vec2 c = vUv * 2.0 - 1.0;
    c *= 0.975 + 0.025 * dot(c, c);
    // a change of channel: the picture opens out from a bright line
    float on = smoothstep(0.0, 0.28, uSince);
    c.y /= max(on, 0.02);
    // the whole picture trembles by a fraction of a line
    c.x += (hash(vec2(floor(vUv.y * uLines), floor(uTime * 24.0))) - 0.5) * 0.0012;
    vec2 uv = c * 0.5 + 0.5;

    // the three guns never quite converge away from the centre
    vec2 fringe = c * 0.0016;
    vec2 px = vec2(1.0 / 800.0, 0.0);
    vec3 col;
    col.r = (tube(uv + fringe).r + tube(uv + fringe + px).r) * 0.5;
    col.g = (tube(uv).g + tube(uv + px).g) * 0.5;
    col.b = (tube(uv - fringe).b + tube(uv - fringe + px).b) * 0.5;
    // bright areas bleed sideways into the phosphor
    vec3 smear = (tube(uv - px * 3.0) + tube(uv + px * 3.0)) * 0.5;
    col += max(smear - 0.35, 0.0) * 0.22;

    // scanlines, fading out when they would be finer than a screen pixel
    float fine = fwidth(uv.y * uLines);
    float line = 0.5 + 0.5 * cos(uv.y * uLines * 6.2832);
    float lum = dot(col, vec3(0.3, 0.6, 0.1));
    float scan = mix(1.0, mix(0.42, 1.0, pow(line, 1.0 + lum)), smoothstep(0.9, 0.3, fine));
    col *= scan;
    // phosphor stripes
    float stripe = mod(gl_FragCoord.x, 3.0);
    vec3 mask = vec3(stripe < 1.0 ? 1.0 : 0.0, stripe >= 1.0 && stripe < 2.0 ? 1.0 : 0.0, stripe >= 2.0 ? 1.0 : 0.0);
    col *= mix(vec3(1.0), 0.72 + mask * 0.84, 0.3);

    // a slow bright band rolling down, mains flicker, and noise in the signal
    float band = fract(uv.y * 0.6 + uTime * 0.09);
    col *= 1.0 + 0.07 * smoothstep(0.0, 0.08, band) * smoothstep(0.2, 0.08, band);
    col *= 0.985 + 0.015 * sin(uTime * 110.0);
    col += (hash(uv * vec2(800.0, 600.0) + uTime * 60.0) - 0.5) * 0.045;

    // the picture dims towards the rim of the tube
    vec2 e = vUv * (1.0 - vUv);
    col *= pow(clamp(e.x * e.y * 18.0, 0.0, 1.0), 0.32);
    // the tube glows a touch even where the picture is black, and flares as it switches
    col = pow(col, vec3(1.12)) * 1.4 + vec3(0.012, 0.016, 0.026);
    col *= 1.0 + 3.0 * (1.0 - on);

    // the room reflected in curved glass: a soft glare, stronger at grazing angles
    vec3 nrm = normalize(vNormal);
    float fres = pow(1.0 - clamp(dot(nrm, normalize(vView)), 0.0, 1.0), 3.0);
    float glare = smoothstep(0.75, 0.0, length(vUv - vec2(0.2, 0.86)));
    col += vec3(1.0, 0.86, 0.7) * (glare * 0.035 + fres * 0.12);

    gl_FragColor = vec4(max(col, 0.0), 1.0);
  }
`;

/** The TV's picture, drawn on the tube's own curved glass. */
export function TvScreen({ url }: { url: string }) {
  const { scene } = useGLTF(url);
  const geometry = useMemo(() => glassGeometry(scene), [scene]);
  const fonts = useFonts();
  const lang = useLang();
  const focus = useRoom((s) => s.focus);
  const tvScreen = useRoom((s) => s.tvScreen);
  const booted = useRoom((s) => s.booted);
  // The machine starts the first time it is clicked into. After that it stays on: leaving
  // the TV leaves the desktop as it was, and coming back does not start it again.
  const [phase, setPhase] = useState<"off" | "boot" | "on">("off");
  const bootAt = useRef(0);
  if (!booted && phase !== "off") setPhase("off");
  if (phase === "off" && focus === "tv" && booted) setPhase("boot");
  const mode: TvMode = !booted ? "enter" : phase === "boot" ? "boot" : phase === "on" ? tvScreen : "idle";

  const { canvas, game, uniforms } = useMemo(() => {
    const make = (w: number, h: number) => {
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      return c;
    };
    const canvas = make(TV_W, TV_H);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.generateMipmaps = false;
    map.minFilter = THREE.LinearFilter;
    return {
      canvas,
      game: make(768, 672),
      uniforms: { uMap: { value: map }, uTime: { value: 0 }, uSince: { value: 10 }, uLines: { value: 240 } },
    };
  }, []);
  useEffect(() => () => uniforms.uMap.value.dispose(), [uniforms]);

  // every change of picture starts with the tube switching over
  useEffect(() => {
    uniforms.uSince.value = 0;
  }, [mode, uniforms]);

    void game;

  // a screen asked for by name (from the navigation) starts its program on the desktop
  useEffect(() => {
    if (focus === "tv") tvShow(tvScreen);
  }, [focus, tvScreen]);

  useEffect(() => {
    if (focus !== "tv") return;
    const onKey = (e: KeyboardEvent) => {
      if (!tvKey(e, useLangStore.getState().lang)) return;
      e.preventDefault();
      e.stopPropagation();
    };
    // a drag that ends off the glass still has to end
    const onUp = () => tvPointerOut();
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("pointerup", onUp);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("pointerup", onUp);
    };
  }, [focus]);

  const last = useRef(-1);
  useFrame(({ clock }, dt) => {
    const t = clock.elapsedTime;
    uniforms.uTime.value = t;
    uniforms.uSince.value += dt;
    if (mode === "boot" && bootAt.current === 0) bootAt.current = t;
    if (mode !== "boot") bootAt.current = 0;
    if (mode === "boot" && t - bootAt.current > BOOT_TIME) setPhase("on");
    // the idle card, and a desktop nobody is at, only need a few frames a second; a screen in use is redrawn every frame
    if ((mode === "idle" || mode === "enter" || (mode !== "boot" && focus !== "tv")) && t - last.current < 1 / 12) return;
    last.current = t;
    drawTv(canvas.getContext("2d")!, mode, lang, fonts, mode === "boot" ? t - bootAt.current : t, game);
    uniforms.uMap.value.needsUpdate = true;
  });

  const live = focus === "tv" && phase === "on";
  const glass = useRef<THREE.Mesh>(null);
  const camera = useThree((s) => s.camera);
  useEffect(() => {
    tvLink.live = live;
  }, [live]);
  useEffect(() => {
    // the picture's u, v run straight across the glass in its own x, y (see glassGeometry)
    tvLink.worldAt = (u, v, out) => {
      out.set(TUBE.x0 + u * (TUBE.x1 - TUBE.x0), TUBE.y0 + v * (TUBE.y1 - TUBE.y0), TUBE.z);
      return glass.current ? glass.current.localToWorld(out) : out;
    };
    const a = tvLink.worldAt(0, 0.5, new THREE.Vector3());
    const b = tvLink.worldAt(1, 0.5, new THREE.Vector3());
    tvLink.span = a.distanceTo(b);
    return () => {
      tvLink.worldAt = null;
    };
  }, []);
  // leaving the TV leaves it at its usual distance for next time
  useEffect(() => {
    if (focus !== "tv") zoomTv(1);
  }, [focus]);

  // A finger on the glass. A tap is a click; a drag moves what it takes hold of (a window, an
  // icon, the brush), scrolls the page it started on, or, leaning in, moves the view across the
  // tube; two fingers lean in to the tube or back. The picture never leaves the tube.
  const fingers = useRef(new Map<number, { x: number; y: number; at: THREE.Vector3 | null }>());
  const press = useRef<null | { id: number; mode: "os" | "scroll" | "pan" | "none"; x: number; y: number; v: number }>(null);
  const pinch = useRef<null | { gap: number; z: number }>(null);
  const gapNow = () => {
    const [a, b] = [...fingers.current.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };
  const touchDown = (e: ThreeEvent<PointerEvent>) => {
    const ne = e.nativeEvent;
    (e.target as Element).setPointerCapture(e.pointerId);
    fingers.current.set(ne.pointerId, { x: ne.clientX, y: ne.clientY, at: e.point.clone() });
    if (fingers.current.size === 2) {
      // a second finger makes it a pinch: whatever the first had hold of is let go
      if (press.current?.mode === "os") tvPointerOut();
      press.current = null;
      const [a, b] = [...fingers.current.values()];
      if (tvZoom.z <= 1.02 && a.at && b.at) tvZoom.point.copy(a.at).add(b.at).multiplyScalar(0.5);
      pinch.current = { gap: gapNow(), z: tvZoom.z };
      return;
    }
    if (fingers.current.size > 2 || press.current || !e.uv) return;
    const lang = useLangStore.getState().lang;
    tvPointer(e.uv.x, e.uv.y, "move", lang);
    tvPointer(e.uv.x, e.uv.y, "down", lang);
    const held = osHolding();
    const leaning = tvZoom.z > 1.02;
    let mode: "os" | "scroll" | "pan" | "none" = "none";
    if (held === "marquee" && leaning) {
      // leaning in, a drag over the bare desktop moves the view rather than drawing a box
      tvPointerOut();
      mode = "pan";
    } else if (held) mode = "os";
    else if (frontScrolls() && osOverFront(e.uv.x * TV_W, (1 - e.uv.y) * TV_H)) mode = "scroll";
    else if (leaning) mode = "pan";
    press.current = { id: ne.pointerId, mode, x: ne.clientX, y: ne.clientY, v: e.uv.y };
  };
  const right = useMemo(() => new THREE.Vector3(), []);
  const up = useMemo(() => new THREE.Vector3(), []);
  const touchMove = (e: ThreeEvent<PointerEvent>) => {
    const ne = e.nativeEvent;
    const f = fingers.current.get(ne.pointerId);
    if (!f) return;
    f.x = ne.clientX;
    f.y = ne.clientY;
    if (pinch.current && fingers.current.size >= 2) {
      tvZoom.z = Math.min(3, Math.max(1, (pinch.current.z * gapNow()) / pinch.current.gap));
      return;
    }
    const p = press.current;
    if (!p || p.id !== ne.pointerId) return;
    const dx = ne.clientX - p.x;
    const dy = ne.clientY - p.y;
    p.x = ne.clientX;
    p.y = ne.clientY;
    if (p.mode === "scroll" && e.uv) {
      // the page follows the finger
      tvWheel(((e.uv.y - p.v) * TV_H) / 0.6);
      p.v = e.uv.y;
    } else if (p.mode === "pan") {
      // the view slides the other way to the finger, a screen pixel for a screen pixel
      const cam = camera as THREE.PerspectiveCamera;
      const perPx = (2 * cam.position.distanceTo(tvZoom.point) * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2))) / window.innerHeight;
      right.setFromMatrixColumn(cam.matrixWorld, 0);
      up.setFromMatrixColumn(cam.matrixWorld, 1);
      tvZoom.point.addScaledVector(right, -dx * perPx).addScaledVector(up, dy * perPx);
      // but not off the tube
      const a = tvLink.worldAt?.(0, 0, new THREE.Vector3());
      const b = tvLink.worldAt?.(1, 1, new THREE.Vector3());
      if (a && b) tvZoom.point.set(THREE.MathUtils.clamp(tvZoom.point.x, Math.min(a.x, b.x), Math.max(a.x, b.x)), THREE.MathUtils.clamp(tvZoom.point.y, Math.min(a.y, b.y), Math.max(a.y, b.y)), tvZoom.point.z);
    } else if (p.mode === "os" && e.uv) {
      tvPointer(e.uv.x, e.uv.y, "move", useLangStore.getState().lang);
    }
  };
  const touchUp = (e: ThreeEvent<PointerEvent>) => {
    const ne = e.nativeEvent;
    fingers.current.delete(ne.pointerId);
    if (pinch.current) {
      if (fingers.current.size < 2) pinch.current = null;
      return;
    }
    const p = press.current;
    if (!p || p.id !== ne.pointerId) return;
    press.current = null;
    if (e.uv && (p.mode === "os" || p.mode === "none")) tvPointer(e.uv.x, e.uv.y, "up", useLangStore.getState().lang);
    // a finger leaves no pointer behind on the glass
    tvPointerOut();
  };
  const touchCancel = (e: ThreeEvent<PointerEvent>) => {
    fingers.current.delete(e.nativeEvent.pointerId);
    if (fingers.current.size < 2) pinch.current = null;
    press.current = null;
    tvPointerOut();
  };

  return (
    <>
      <TvGlow canvas={canvas} />
      <mesh
        ref={glass}
        geometry={geometry}
        // Before the visitor is in, the glass carries the two ways in: with sound, or without.
        // The click stops here, so it does not go on to pick up whatever is behind it.
        onPointerMove={(e: ThreeEvent<PointerEvent>) => {
          holdMove(e.nativeEvent.clientX, e.nativeEvent.clientY);
          if (touch()) {
            if (live && e.pointerType === "touch") {
              e.stopPropagation();
              touchMove(e);
            }
            return;
          }
          if (!booted && e.uv) {
            const answer = enterAnswer(e.uv.x, e.uv.y);
            enterPoint(answer);
            hint(null);
            // the two ways in are choices: show the hand while one is under the pointer
            document.body.style.cursor = answer ? "pointer" : "";
            return;
          }
          if (!live || !e.uv) return;
          e.stopPropagation();
          tvPointer(e.uv.x, e.uv.y, "move", lang);
          // the desktop draws its own pointer on the glass, so the real one is hidden over it
          document.body.style.cursor = "none";
        }}
        onClick={(e: ThreeEvent<MouseEvent>) => {
          if (booted || !e.uv) return;
          e.stopPropagation();
          const answer = enterAnswer(e.uv.x, e.uv.y);
          if (!answer) return;
          tap(`tv-enter-${answer}`, null, e.nativeEvent.clientX, e.nativeEvent.clientY, () => {
            enterPoint(null);
            hint(null);
            useRoom.getState().setSound(answer === "on");
            blip(880, 0.12);
            useRoom.getState().setBooted();
          });
        }}
        onPointerDown={(e: ThreeEvent<PointerEvent>) => {
          if (!e.uv) return;
          if (!booted) {
            const answer = enterAnswer(e.uv.x, e.uv.y);
            if (answer) holdStart(`tv-enter-${answer}`, null, e.nativeEvent.clientX, e.nativeEvent.clientY);
            return;
          }
          if (!live) return;
          e.stopPropagation();
          if (e.pointerType === "touch") return touchDown(e);
          holdStart("tv-screen", "tv_touch", e.nativeEvent.clientX, e.nativeEvent.clientY);
          if (tap("tv-screen", "tv_touch", e.nativeEvent.clientX, e.nativeEvent.clientY, () => {})) tvPointer(e.uv.x, e.uv.y, "down", lang);
        }}
        onPointerUp={(e: ThreeEvent<PointerEvent>) => {
          holdCancel();
          if (live && e.pointerType === "touch") {
            e.stopPropagation();
            e.nativeEvent.stopPropagation();
            return touchUp(e);
          }
          if (!live || !e.uv) return;
          // handled here, on the glass, so the window's own listener does not also hide the pointer
          e.stopPropagation();
          e.nativeEvent.stopPropagation();
          tvPointer(e.uv.x, e.uv.y, "up", lang);
        }}
        onPointerCancel={(e: ThreeEvent<PointerEvent>) => {
          holdCancel();
          if (e.pointerType === "touch") touchCancel(e);
        }}
        onWheel={(e: ThreeEvent<WheelEvent>) => {
          if (!live) return;
          e.stopPropagation();
          tvWheel(e.deltaY);
        }}
        onPointerOut={() => {
          if (!booted) {
            enterPoint(null);
            hint(null);
            document.body.style.cursor = "";
          }
          tvPointerOut();
          if (live) document.body.style.cursor = "";
        }}
      >
        <shaderMaterial vertexShader={vert} fragmentShader={frag} uniforms={uniforms} toneMapped={false} polygonOffset polygonOffsetFactor={-2} polygonOffsetUnits={-2} />
      </mesh>
    </>
  );
}
