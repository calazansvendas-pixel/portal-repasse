// Troca a praça antiga dos assistentes (identificada pelo nome de uma pessoa) pela praça oficial.
// Só mexe em `users` cuja `praca` é um dos valores antigos; o valor anterior fica em `pracaAnterior`,
// então dá para desfazer. Pode rodar mais de uma vez.
//
// Rodar o --apply somente DEPOIS que o código com a lista oficial estiver em produção.
//
// Uso: npm run migrar:pracas             (só simula, não grava nada)
//      npm run migrar:pracas -- --apply  (grava)

import { config } from "dotenv";
import { cert, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

config({ path: ".env.local" });

// Os destinos precisam existir em PRACAS_OFICIAIS (src/lib/pracas.ts).
const DE_PARA = {
  layza: "Serra",
  eliane: "Vila Velha",
  catharina: "Jardim Camburi",
};
const aplicar = process.argv.includes("--apply");

const projectId = process.env.FIREBASE_ADMIN_PROJECT_ID;
const clientEmail = process.env.FIREBASE_ADMIN_CLIENT_EMAIL;
const privateKey = process.env.FIREBASE_ADMIN_PRIVATE_KEY?.replace(/\\n/g, "\n");
if (!projectId || !clientEmail || !privateKey) {
  console.error("Faltam credenciais do Admin SDK em .env.local. Veja .env.local.example.");
  process.exit(1);
}

const db = getFirestore(initializeApp({ credential: cert({ projectId, clientEmail, privateKey }) }));

const snap = await db.collection("users").where("praca", "in", Object.keys(DE_PARA)).get();

console.log(aplicar ? "MODO GRAVAÇÃO (--apply)" : "SIMULAÇÃO: nada será gravado");
console.log(`${snap.size} cadastro(s) com praça antiga.\n`);
for (const doc of snap.docs) {
  const { nome, email, praca, status } = doc.data();
  console.log(`- ${nome ?? email ?? doc.id} (${status ?? "sem status"}): ${praca} → ${DE_PARA[praca]}`);
}

if (!snap.size) process.exit(0);
if (!aplicar) {
  console.log("\nPara gravar: npm run migrar:pracas -- --apply");
  process.exit(0);
}

const lote = db.batch();
const agora = new Date().toISOString();
for (const doc of snap.docs) {
  const antiga = doc.data().praca;
  lote.update(doc.ref, { praca: DE_PARA[antiga], pracaAnterior: antiga, atualizadoEm: agora });
}
await lote.commit();
console.log(`\n${snap.size} cadastro(s) atualizado(s).`);
process.exit(0);
