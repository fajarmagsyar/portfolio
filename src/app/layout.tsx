import type { Metadata, Viewport } from "next";
import { Archivo, Caveat, Jost, Permanent_Marker, Cedarville_Cursive, DotGothic16, EB_Garamond, UnifrakturCook } from "next/font/google";
import localFont from "next/font/local";
import { BASE_PATH } from "@/asset";
import "./globals.css";

// Zen Kaku Gothic New, cut down to Latin text, punctuation and a few symbols (fonts/, made with
// pyftsubset). From Google it is a Japanese face in over a hundred pieces per weight, and a
// canvas that draws with it makes the browser fetch every piece: some 3 MB for the room.
const body = localFont({
  variable: "--font-body",
  display: "swap",
  src: [
    { path: "./fonts/zen-kaku-gothic-new-Regular.woff2", weight: "400", style: "normal" },
    { path: "./fonts/zen-kaku-gothic-new-Medium.woff2", weight: "500", style: "normal" },
    { path: "./fonts/zen-kaku-gothic-new-Bold.woff2", weight: "700", style: "normal" },
  ],
});

const screen = DotGothic16({
  variable: "--font-screen",
  weight: "400",
  subsets: ["latin"],
});

// The name in the corner of the room: a heavy grotesque, set at its widest.
const display = Archivo({
  variable: "--font-display",
  axes: ["wdth"],
  subsets: ["latin"],
});

// The lite page's poster lettering: a Futura-style geometric sans with a single-storey "a".
const poster = Jost({
  variable: "--font-poster",
  subsets: ["latin"],
});

const hand = Caveat({
  variable: "--font-hand",
  weight: ["500", "700"],
  subsets: ["latin"],
});

// Joined-up handwriting, as written with a pen: for the line on the cover of the photo album.
const script = Cedarville_Cursive({
  variable: "--font-script",
  weight: "400",
  subsets: ["latin"],
});

// Felt-tip on masking tape: for the workplace names on the cassettes.
const marker = Permanent_Marker({
  variable: "--font-marker",
  weight: "400",
  subsets: ["latin"],
});

// For the diploma on the desk: an old-style blackletter for the name of the university, and a book serif for the rest.
const black = UnifrakturCook({
  variable: "--font-black",
  weight: "700",
  subsets: ["latin"],
});

const serif = EB_Garamond({
  variable: "--font-serif",
  weight: ["500", "700"],
  subsets: ["latin"],
});

// Where the site is published (GitHub Pages, under the base path). Link previews need full URLs.
const SITE = process.env.NEXT_PUBLIC_SITE_URL ?? "https://fajarmagsyar.github.io";
const TITLE = "Fajar Magsyar — Software Engineer";
const DESCRIPTION = "Portofolio Fajar Magsyar, full stack programmer di Surabaya. Sebuah kamar 3D berisi TV tabung, kaset, CD, dan gitar.";

export const metadata: Metadata = {
  metadataBase: new URL(`${SITE}${BASE_PATH}/`),
  title: TITLE,
  description: DESCRIPTION,
  // the picture a shared link shows: the room at night, from the chair
  openGraph: {
    type: "website",
    url: "/",
    siteName: "Fajar Magsyar",
    title: TITLE,
    description: DESCRIPTION,
    locale: "id_ID",
    images: [{ url: "/og.jpg", width: 1200, height: 630, alt: "Kamar 3D malam hari: TV tabung bertuliskan Fajar Magsyar di atas meja, dengan lampu, kaset, dan jendela berhujan" }],
  },
  twitter: {
    card: "summary_large_image",
    title: TITLE,
    description: DESCRIPTION,
    images: ["/og.jpg"],
  },
};

export const viewport: Viewport = {
  themeColor: "#15100c",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

// Runs before first paint: if this device will get the 3D room, hide the static
// markup so it does not flash before the room mounts. Mirrors canRunRoom() in Home.tsx.
const preflight = `(function(){try{var p=new URLSearchParams(location.search);var r=p.get('room');var f=r==='1';var ok=r!=='0'&&!matchMedia('(prefers-reduced-motion: reduce)').matches&&!!document.createElement('canvas').getContext('webgl2');if((location.pathname==='/'||location.pathname==='${BASE_PATH}'||location.pathname==='${BASE_PATH}/')&&(f||ok))document.documentElement.classList.add('will-room');}catch(e){}try{var t=localStorage.getItem('theme');if(t!=='light'&&t!=='dark')t=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';document.documentElement.dataset.theme=t;}catch(e){}})();`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="id" className={`${body.variable} ${screen.variable} ${hand.variable} ${display.variable} ${poster.variable} ${script.variable} ${marker.variable} ${black.variable} ${serif.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: preflight }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
