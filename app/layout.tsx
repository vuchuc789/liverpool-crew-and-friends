import type { Metadata } from "next";
import { Caveat, Patrick_Hand } from "next/font/google";
import { Analytics } from "@vercel/analytics/next";
import "./globals.css";

const hand = Patrick_Hand({
  variable: "--font-hand-src",
  subsets: ["latin"],
  weight: "400",
});

const caveat = Caveat({
  variable: "--font-caveat-src",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Liverpool Crew & Friends",
  description:
    "Photos, videos, and good times from the Liverpool crew and friends.",
};

const themeScript = `(function(){try{var t=localStorage.getItem('lcf-theme');if(['black','white','pink','yellow'].indexOf(t)!==-1){document.documentElement.dataset.theme=t;}}catch(e){}})();`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      data-theme="black"
      suppressHydrationWarning
      className={`${hand.variable} ${caveat.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        {children}
        <Analytics />
      </body>
    </html>
  );
}
