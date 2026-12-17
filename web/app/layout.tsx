import "./globals.css";
import "../components/workflow.css";
import "../components/appearance.css";
import Appearance from "../components/appearance";
import "../components/agent-avatar.css";
import { headers } from "next/headers";
import { Inter, JetBrains_Mono, Space_Grotesk } from "next/font/google";
import "../components/studio/studio.css";
import WorkspaceVisuals from "../components/workspace-visuals";
import WorkspaceFooter from "../components/workspace-footer";
import Icon from "../components/studio/icon";

const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  weight: ["500", "700"],
  variable: "--font-display",
  display: "swap",
});
const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-sans",
  display: "swap",
});
const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata = {
  title: "Startup Simulator | Executive Studio",
  description: "Autonomous Startup Simulator (ASim) — supervised multi-agent business simulation workspace",
};
export default async function Layout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  await headers(); // Per-request nonce must never be reused from static HTML.
  return (
    <html
      lang="en"
      className={`${spaceGrotesk.variable} ${inter.variable} ${jetbrainsMono.variable}`}
    >
      <body>
        <Appearance/>
        <WorkspaceVisuals/>
        <header className="site-header">
          <a href="/" className="site-brand">
            <Icon name="studio" /> Startup Simulator
          </a>
          <span>Executive Studio · Simulation Workspace</span>
        </header>
        <div className="site-main">{children}</div>
        <WorkspaceFooter/>
      </body>
    </html>
  );
}
