import { AdminReportDetailPage } from "@/components/admin/admin-report-detail";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <AdminReportDetailPage id={id} />;
}
