import type { ReactNode } from "react";
import RootLayout from "../../../src/app/layout";
import "./fixture.css";

export { viewport } from "../../../src/app/layout";

export default function FixtureLayout({ children }: { children: ReactNode }) {
  return <RootLayout>{children}</RootLayout>;
}
