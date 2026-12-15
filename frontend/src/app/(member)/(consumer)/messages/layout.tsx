import type { ReactNode } from "react";
import { MessagingWorkspace } from "@/components/features/messaging-workspace";

export default function MessagesLayout({ children }: { children: ReactNode }) {
  return <MessagingWorkspace>{children}</MessagingWorkspace>;
}
