import { notFound } from "next/navigation";
import Landing from "../../../../src/app/page";
import AuthPage from "../../../../src/app/auth/[mode]/page";
import ExperiencePage from "../../../../src/app/experiences/[slug]/page";
import CommunityPage from "../../../../src/app/communities/[slug]/page";
import PublicProfilePage from "../../../../src/app/users/[username]/page";
import Guidelines from "../../../../src/app/guidelines/page";
import type { ReactNode } from "react";
import { MemberLayout } from "@/components/features/member-layout";
import { MemberSession } from "@/components/features/member-session";
import { MessagingWorkspace } from "@/components/features/messaging-workspace";
import { MemberThread } from "@/components/features/member-thread";
import Discover from "@/app/(member)/(consumer)/home/discover/page";
import Explore from "@/app/(member)/(consumer)/home/explore/page";
import Clubs from "@/app/(member)/(consumer)/home/communities/page";
import Host from "@/app/(member)/(consumer)/home/host/page";
import Activities from "@/app/(member)/(consumer)/home/my-activities/page";
import Profile from "@/app/(member)/(consumer)/home/profile/page";
import Onboarding from "@/app/(member)/(consumer)/onboarding/page";
import Notifications from "@/app/(member)/(consumer)/notifications/page";
import Preferences from "@/app/(member)/(consumer)/notifications/settings/page";
import CreateCommunity from "@/app/(member)/(consumer)/communities/new/page";
import { SafetyPortal } from "@/components/features/safety-portal";
import { AdminOverviewPage } from "@/components/admin/admin-overview";
import { AdminUsersPage } from "@/components/admin/admin-users";
import { AdminUserDetailPage } from "@/components/admin/admin-user-detail";

function member(children: ReactNode) {
  return <MemberSession userId="mira" sessionId="session-mira">{children}</MemberSession>;
}

function consumer(children: ReactNode) {
  return member(<MemberLayout>{children}</MemberLayout>);
}

// A separate loopback-only Next app. Production routes and auth guards are never mounted here.
export default async function FixturePage({
  params,
  searchParams,
}: {
  params: Promise<{ path?: string[] }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const [group, value, detail] = (await params).path ?? [];
  if (!group) return <Landing />;
  if (group === "auth") return <AuthPage params={Promise.resolve({ mode: value })} searchParams={searchParams} />;
  if (group === "home") {
    if (value === "host") return consumer(<Host searchParams={searchParams} />);
    const views = { discover: Discover, explore: Explore, communities: Clubs, "my-activities": Activities, profile: Profile };
    const View = views[value as keyof typeof views];
    if (View) return consumer(<View />);
  }
  if (group === "experiences") return <ExperiencePage params={Promise.resolve({ slug: value })} />;
  if (group === "users") return <PublicProfilePage params={Promise.resolve({ username: value })} />;
  if (group === "guidelines") return <Guidelines />;
  if (group === "messages") return consumer(<MessagingWorkspace>{value && <MemberThread id={value} />}</MessagingWorkspace>);
  if (group === "notifications") return consumer(value ? <Preferences /> : <Notifications />);
  if (group === "onboarding") return consumer(<Onboarding />);
  if (group === "communities" && value === "new") return consumer(<CreateCommunity />);
  if (group === "communities") return <CommunityPage params={Promise.resolve({ slug: value })} />;
  if (group === "safety") return member(<SafetyPortal />);
  if (group === "admin") {
    if (value === "users") return member(detail ? <AdminUserDetailPage id={detail} /> : <AdminUsersPage />);
    return member(<AdminOverviewPage />);
  }
  notFound();
}
