import { notFound } from "next/navigation";
import { Brand } from "@/components/layout/brand";
import { AuthForm, type AuthMode } from "@/components/features/auth-form";

export default async function AuthPage({ params }: { params: Promise<{ mode: string }> }) {
  const { mode } = await params;
  if (!["login", "register", "recover", "reset", "verify"].includes(mode)) notFound();
  return <main className="auth-page"><Brand /><AuthForm key={mode} mode={mode as AuthMode} /></main>;
}
