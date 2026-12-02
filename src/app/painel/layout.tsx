import { PainelShell } from "@/components/painel/PainelShell";

export default function PainelLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <PainelShell>{children}</PainelShell>;
}
