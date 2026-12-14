// Leva o array `mensagensEnviadas` das pastas para a subcoleção `mensagens_enviadas`.
//
// Uso: node scripts/migrar-mensagens-enviadas.mjs                  (só mostra o que faria)
//      node scripts/migrar-mensagens-enviadas.mjs --apply          (copia; o array fica)
//      node scripts/migrar-mensagens-enviadas.mjs --apply --retirar-array
//          (copia e retira o array: SÓ depois que a produção (main) já ler a subcoleção)
//
// Antes: node scripts/backup-legado.mjs --colecoes=pastas_operacionais

import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { config } from "dotenv";
import { cert, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

const raiz = path.resolve(import.meta.dirname, "..");
const require = createRequire(path.join(raiz, "package.json"));
const ts = require("typescript");
config({ path: path.join(raiz, ".env.local") });

// Usa a mesma função do portal (coberta pelos testes): carrega o TypeScript de src/.
const cache = new Map();
function carregar(arquivo) {
  if (cache.has(arquivo)) return cache.get(arquivo).exports;
  const modulo = { exports: {} };
  cache.set(arquivo, modulo);
  const js = ts.transpileModule(fs.readFileSync(arquivo, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
  const importar = (nome) => {
    if (!nome.startsWith("@/") && !nome.startsWith(".")) return require(nome);
    const base = nome.startsWith("@/") ? path.join(raiz, "src", nome.slice(2)) : path.resolve(path.dirname(arquivo), nome);
    return carregar([`${base}.ts`, `${base}.tsx`, path.join(base, "index.ts")].find((c) => fs.existsSync(c)));
  };
  new Function("module", "exports", "require", js)(modulo, modulo.exports, importar);
  return modulo.exports;
}
const { migrarHistoricoDaPasta, listarMensagensEnviadas, COLECAO_ENVIOS } = carregar(path.join(raiz, "src/lib/server/mensagensEnviadas.ts"));

const projectId = process.env.FIREBASE_ADMIN_PROJECT_ID;
const clientEmail = process.env.FIREBASE_ADMIN_CLIENT_EMAIL;
const privateKey = process.env.FIREBASE_ADMIN_PRIVATE_KEY?.replace(/\\n/g, "\n");
if (!projectId || !clientEmail || !privateKey) {
  console.error("Faltam credenciais do Admin SDK em .env.local. Veja .env.local.example.");
  process.exit(1);
}
const db = getFirestore(initializeApp({ credential: cert({ projectId, clientEmail, privateKey }) }));

const aplicar = process.argv.includes("--apply");
const retirarArray = process.argv.includes("--retirar-array");

const comArray = (await db.collection("pastas_operacionais").get()).docs.filter((d) => d.data().mensagensEnviadas?.length);
const esperadas = comArray.reduce((n, d) => n + d.data().mensagensEnviadas.length, 0);
console.log(`Pastas com histórico no array: ${comArray.length} (${esperadas} mensagens).`);
if (!aplicar) {
  console.log("Nada foi gravado. Use --apply para copiar.");
  process.exit(0);
}

let falhas = 0;
for (const d of comArray) {
  const antigas = d.data().mensagensEnviadas;
  await migrarHistoricoDaPasta(db, d.id, { retirarArray });
  // Confere relendo: cada mensagem do array tem de estar na subcoleção, com o mesmo texto.
  const copiadas = new Map((await d.ref.collection(COLECAO_ENVIOS).get()).docs.map((s) => [s.id, s.data()]));
  const faltando = antigas.filter((m) => copiadas.get(m.id)?.texto !== m.texto);
  falhas += faltando.length;
  console.log(`${d.id}: ${antigas.length - faltando.length}/${antigas.length} na subcoleção; histórico exibido: ${(await listarMensagensEnviadas(db, d.id)).length}`);
}
console.log(falhas ? `${falhas} mensagem(ns) NÃO conferem.` : "Todas as mensagens conferidas.");
process.exit(falhas ? 1 : 0);
