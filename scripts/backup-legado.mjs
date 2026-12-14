// Backup das coleções do sistema antigo (com subcoleções) num JSON em backups/. SÓ LÊ o Firestore.
// O arquivo contém dados reais de clientes: backups/ está no .gitignore e não pode ser commitado.
//
// Uso: node scripts/backup-legado.mjs
//      node scripts/backup-legado.mjs --colecoes=pastas_operacionais,configuracoes   (outras coleções)

import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { config } from "dotenv";
import { cert, initializeApp } from "firebase-admin/app";
import { DocumentReference, GeoPoint, Timestamp, getFirestore } from "firebase-admin/firestore";

const raiz = path.resolve(import.meta.dirname, "..");
config({ path: path.join(raiz, ".env.local") });

const pedidas = process.argv.find((a) => a.startsWith("--colecoes="))?.slice("--colecoes=".length).split(",").filter(Boolean);
const COLECOES = pedidas ?? [
  "registros",
  "importacoes",
  "tarefas",
  "notificacoes",
  "regras_auditoria",
  "organograma_etapas",
  "checklists_clientes",
];

const projectId = process.env.FIREBASE_ADMIN_PROJECT_ID;
const clientEmail = process.env.FIREBASE_ADMIN_CLIENT_EMAIL;
const privateKey = process.env.FIREBASE_ADMIN_PRIVATE_KEY?.replace(/\\n/g, "\n");
if (!projectId || !clientEmail || !privateKey) {
  console.error("Faltam credenciais do Admin SDK em .env.local. Veja .env.local.example.");
  process.exit(1);
}
const db = getFirestore(initializeApp({ credential: cert({ projectId, clientEmail, privateKey }) }));

/** Tipos do Firestore que o JSON não representa ganham uma marca, para dar para restaurar. */
function paraJson(v) {
  if (v instanceof Timestamp) return { __tipo: "timestamp", segundos: v.seconds, nanos: v.nanoseconds };
  if (v instanceof GeoPoint) return { __tipo: "geopoint", latitude: v.latitude, longitude: v.longitude };
  if (v instanceof DocumentReference) return { __tipo: "referencia", caminho: v.path };
  if (Buffer.isBuffer(v)) return { __tipo: "bytes", base64: v.toString("base64") };
  if (typeof v === "number" && !Number.isFinite(v)) return { __tipo: "numero", valor: String(v) };
  if (Array.isArray(v)) return v.map(paraJson);
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, paraJson(x)]));
  return v;
}

const documentos = [];
const contagem = Object.fromEntries(COLECOES.map((c) => [c, 0]));

async function lerColecao(colecao, rotulo) {
  contagem[rotulo] ??= 0;
  // listDocuments também traz "pais vazios": documentos apagados que ainda têm subcoleção.
  const refs = await colecao.listDocuments();
  for (let i = 0; i < refs.length; i += 25) {
    const grupo = refs.slice(i, i + 25);
    const snaps = await db.getAll(...grupo);
    await Promise.all(
      snaps.map(async (snap) => {
        if (snap.exists) {
          documentos.push({ caminho: snap.ref.path, dados: paraJson(snap.data()) });
          contagem[rotulo]++;
        }
        for (const sub of await snap.ref.listCollections()) await lerColecao(sub, `${rotulo}/*/${sub.id}`);
      })
    );
  }
}

for (const nome of COLECOES) await lerColecao(db.collection(nome), nome);
documentos.sort((a, b) => a.caminho.localeCompare(b.caminho));

const agora = new Date();
const d2 = (n) => String(n).padStart(2, "0");
const carimbo = `${agora.getFullYear()}-${d2(agora.getMonth() + 1)}-${d2(agora.getDate())}-${d2(agora.getHours())}${d2(agora.getMinutes())}`;
const pasta = path.join(raiz, "backups");
const arquivo = path.join(pasta, `${pedidas ? "backup" : "legado"}-portal-repasse-${carimbo}.json`);
mkdirSync(pasta, { recursive: true });
// "wx": nunca sobrescreve um backup que já exista.
writeFileSync(arquivo, JSON.stringify({ projeto: projectId, geradoEm: agora.toISOString(), contagem, documentos }, null, 1), { flag: "wx" });

// Relê o arquivo: só é sucesso se abrir e tiver tudo o que foi lido do banco.
const relido = JSON.parse(readFileSync(arquivo, "utf8"));
if (relido.documentos.length !== documentos.length) {
  console.error("FALHA: o arquivo gravado não confere com o que foi lido.");
  process.exit(1);
}

console.log("Documentos salvos por coleção:");
for (const [nome, n] of Object.entries(contagem)) console.log(`  ${nome.padEnd(32)} ${n}`);
console.log(`  ${"TOTAL".padEnd(32)} ${documentos.length}`);
console.log(`\nArquivo: ${arquivo}`);
console.log(`Tamanho: ${(statSync(arquivo).size / 1024).toFixed(1)} KB (conferido relendo o arquivo)`);

const outras = (await db.listCollections()).map((c) => c.id).filter((c) => !COLECOES.includes(c));
console.log(`\nOutras coleções do banco (fora deste backup): ${outras.join(", ") || "nenhuma"}`);
process.exit(0);
