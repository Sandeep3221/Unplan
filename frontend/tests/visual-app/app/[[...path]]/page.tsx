import { notFound } from "next/navigation";
import Landing from "../../../../src/app/page";
import AuthPage from "../../../../src/app/auth/[mode]/page";
import ExperiencePage from "../../../../src/app/experiences/[slug]/page";
import CommunityPage from "../../../../src/app/communities/[slug]/page";
import PublicProfilePage from "../../../../src/app/users/[username]/page";
import HomePage from "../../../../src/app/(member)/home/[section]/page";
import Guidelines from "../../../../src/app/guidelines/page";
import { MemberPage } from "@/components/features/member-page";
import { SafetyPortal } from "@/components/features/safety-portal";
import { AdminOverviewPage } from "@/components/admin/admin-overview";
import { AdminUsersPage } from "@/components/admin/admin-users";
import { AdminUserDetailPage } from "@/components/admin/admin-user-detail";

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
  if (group === "home" && value) return <HomePage params={Promise.resolve({ section: value })} searchParams={searchParams} />;
  if (group === "experiences") return <ExperiencePage params={Promise.resolve({ slug: value })} />;
  if (group === "users") return <PublicProfilePage params={Promise.resolve({ username: value })} />;
  if (group === "guidelines") return <Guidelines />;
  if (group === "messages") return <MemberPage section={value ? "messages-thread" : "messages"} conversationId={value} />;
  if (group === "notifications") return <MemberPage section={value ? "notifications-settings" : "notifications"} />;
  if (group === "onboarding") return <MemberPage section="onboarding" />;
  if (group === "communities" && value === "new") return <MemberPage section="communities-new" />;
  if (group === "communities") return <CommunityPage params={Promise.resolve({ slug: value })} />;
  if (group === "safety") return <SafetyPortal />;
  if (group === "admin") {
    if (value === "users") return detail ? <AdminUserDetailPage id={detail} /> : <AdminUsersPage />;
    return <AdminOverviewPage />;
  }
  notFound();
}
