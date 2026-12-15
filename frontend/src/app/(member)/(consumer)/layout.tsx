import type { ReactNode } from "react";
import { MemberLayout } from "@/components/features/member-layout";

export default function ConsumerLayout({ children }: { children: ReactNode }) {
  return <MemberLayout>{children}</MemberLayout>;
}
