import { AbasAdmin } from "@/components/admin/AbasAdmin";
import { PainelControle26Etapas } from "@/components/etapas/PainelControle26Etapas";
import { Topbar } from "@/components/layout/Topbar";

export default function Painel26EtapasPage() {
  return (
    <div className="flex flex-col gap-4">
      <Topbar titulo="Painel de Controle • 26 Etapas" />
      <AbasAdmin />
      <PainelControle26Etapas />
    </div>
  );
}
