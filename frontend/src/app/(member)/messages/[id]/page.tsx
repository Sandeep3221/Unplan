import { MemberPage } from "@/components/features/member-page";

export default async function MessageThreadPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <MemberPage section="messages-thread" conversationId={id} />;
}
