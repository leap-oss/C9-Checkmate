import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "C9 CHECKMATE | Fearless Bo5 draft planner",
  description:
    "Fearless best-of-five draft planner for League of Legends coaches: opponent champion pools and draft tendencies from GRID match data, with pick and ban recommendations.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: `(function(){try{var t=localStorage.getItem('checkmate-theme');if(t==='light'||t==='dark')document.documentElement.dataset.theme=t;}catch(e){}})();` }} /></head>
      <body className="antialiased selection:bg-c9/30">
        {children}
      </body>
    </html>
  );
}
