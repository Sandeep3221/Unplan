import { CalendarBlank, ChatCircleDots, Clock, Heart, ShieldCheck, UserCheck, UsersThree } from "@phosphor-icons/react";
import type { NotificationCategory } from "@/types/notifications";

export function NotificationTypeIcon({ category }: { category: NotificationCategory }) {
  switch (category) {
    case "EXPERIENCES":
      return <CalendarBlank className="h-4 w-4 text-[var(--accent)]" weight="regular" aria-hidden="true" />;
    case "PARTICIPATION":
      return <UserCheck className="h-4 w-4 text-[var(--accent)]" weight="regular" aria-hidden="true" />;
    case "COMMUNITIES":
      return <UsersThree className="h-4 w-4 text-[var(--accent)]" weight="regular" aria-hidden="true" />;
    case "SOCIAL":
      return <Heart className="h-4 w-4 text-[var(--accent)]" weight="regular" aria-hidden="true" />;
    case "MESSAGING":
      return <ChatCircleDots className="h-4 w-4 text-[var(--accent)]" weight="regular" aria-hidden="true" />;
    case "REMINDERS":
      return <Clock className="h-4 w-4 text-[var(--accent)]" weight="regular" aria-hidden="true" />;
    case "ACCOUNT":
      return <ShieldCheck className="h-4 w-4 text-[var(--accent)]" weight="regular" aria-hidden="true" />;
  }
}

