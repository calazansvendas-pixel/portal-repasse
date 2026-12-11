import { redirect } from "next/navigation";

// O /login já leva quem está conectado ao primeiro menu liberado para o perfil.
export default function RootPage() {
  redirect("/login");
}
