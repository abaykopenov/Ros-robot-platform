import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ROS Robot Control Platform",
  description: "Web-based control platform for ROS 2 robots",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="dark">
      <body>{children}</body>
    </html>
  );
}
