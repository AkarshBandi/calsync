import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "CalSync",
  description: "Open-source Calendly alternative",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
