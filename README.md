# Portal de Repasse — Morar

Portal interno da Morar Construtora e Incorporadora. Hoje ele tem cinco partes:

- **Login e cadastro** — cada pessoa cria a própria conta, que nasce pendente até ser aprovada.
- **Painel do Administrador** — aprovação de acessos, cargos, hierarquia, permissões, catálogo de
  empreendimentos e parâmetros comerciais.
- **Painel das 26 Etapas** — para cada etapa do repasse: quem cuida, o que fazer, próxima etapa e a
  mensagem para o corretor (somente copiar e colar; nada é enviado automaticamente).
- **Fila Kanban** — cada pasta na coluna da etapa, com responsável, alertas, checklist, histórico
  das importações e mensagem pronta.
  A colaboradora anota no card (sem editar nem apagar) e pode colocá-lo em "Aguardando Retorno"; ele
  volta sozinho quando o prazo vence ou a planilha traz novidade. Os prazos contam só dias úteis (segunda a
  sexta; feriados ainda não são descontados).
- **Importar Planilha** — lê o `.xlsx`/`.xls`/`.csv`/`.tsv` (inclusive o `.xls` em texto do CRM), mostra a conferência (pastas novas, que mudaram de
  etapa ou não) e só grava depois da confirmação. Cada importação fica no histórico e pode ser
  excluída, desfazendo só o que ela fez.

Stack: Next.js 14 (App Router), TypeScript, Tailwind CSS e Firebase (Auth + Firestore), publicado na
Vercel.

## Rodar localmente

1. No Firebase, ative o login por **E-mail/senha** e crie o banco **Firestore**.
2. Copie `.env.local.example` para `.env.local` e preencha (as instruções estão no próprio arquivo).
   O `.env.local` nunca é commitado.
3. Instale e suba:

```bash
npm install
npm run dev
```

Abra http://localhost:3000.

> `localhost`, homologação e produção usam o **mesmo** Firestore: tudo que for salvo em teste é real.

## Rotas

| Rota | Quem acessa |
|---|---|
| `/login`, `/cadastro` | Qualquer pessoa |
| `/painel-administrador` | Quem tem a permissão de gerenciar usuários |
| `/painel-administrador/26-etapas` | Administração, gerência e coordenação |
| `/fila-kanban` | Toda a equipe (menos corretor) |
| `/importar-planilha` | Gerência, coordenação e análise |
| `/dashboard` | Rota antiga: redireciona para `/painel-administrador` |

## Acesso

- Cadastro novo fica **pendente**, sem enxergar nada, até alguém aprovar e escolher o cargo.
- Administração e gerência têm acesso total.
- Um Administrador só pode ser rebaixado pelo Dono.
- Cargos e permissões: `src/lib/auth/cargos.ts`. Menus e proteção de rota: `src/lib/auth/menus.ts`.
- Para criar a conta do Dono num banco novo: `npm run provisionar:dono` (só simula;
  `-- --apply` grava).

## Dados no Firestore

| Coleção | Conteúdo | Quem grava |
|---|---|---|
| `users` | Perfil e acesso | API |
| `usuarios_privado` | CPF, telefone, nascimento, CRECI | API (o navegador não lê) |
| `configuracoes` | Parâmetros comerciais e padrões por cargo | Navegador (parâmetros) e API |
| `configuracoes_etapas` | Regras das 26 etapas, com histórico | API |
| `empreendimentos` | Catálogo de empreendimentos | API |
| `pastas_operacionais` | Pastas do Kanban, com o histórico de cada importação | API (o navegador não lê) |
| `lotes_importacao` | Uma entrada por planilha importada | API (o navegador não lê) |
| `eventos_auditoria` | Log das ações no Kanban; o app só acrescenta, nunca altera ou apaga | API (o navegador não lê) |

Coleções do sistema antigo ainda existem no banco e nas regras, mas o app não as usa. Não apagar sem
backup.

## Verificações

```bash
npx tsc --noEmit   # tipos
npm run lint       # lint
npm run testar     # testes das regras (não usam o Firebase)
npm run build      # build de produção (pare o `npm run dev` antes)
```

## Publicação em 3 camadas

Só avança com aprovação explícita:

1. **Local** — branch de feature, testada em `localhost`.
2. **Homologação** — branch `homologacao`:
   https://portal-repasse-git-homologacao-calazans1.vercel.app
3. **Produção** — branch `main` (a Vercel publica sozinha).

Na Vercel, configure as mesmas variáveis do `.env.local` (as `FIREBASE_ADMIN_*` ficam só no servidor).

As regras do Firestore (`firestore.rules`) **não** são publicadas pela Vercel. `npm run deploy:rules`
publica direto em produção e só pode ser rodado com autorização do Dono.

## Estrutura

```
src/
  app/             páginas e rotas de API
  components/      admin, etapas, auth, layout e ui
  lib/
    auth/          sessão, cargos, permissões e menus
    etapas/        catálogo das 26 etapas e mensagens sugeridas
    kanban/        leitura da planilha, alertas, resumo e mensagem de cada pasta
    server/        acesso ao Firestore pelas rotas de API
    hooks/         leitura de dados na tela
    services/      montagem das mensagens e roteamento por etapa
```

## Pendências técnicas

- **Subir o Next (15 ou 16), numa branch própria.** A linha 14.2 não recebe as correções dos alertas que o
  `npm audit` aponta no `next`, e o `firebase` 10 pede a troca de versão maior. Enquanto isso, o otimizador
  de imagens fica desligado (`next.config.mjs`).
- **Retirar o array antigo do histórico de mensagens**, só depois que a produção (`main`) já ler a
  subcoleção `mensagens_enviadas`:
  `node scripts/backup-legado.mjs --colecoes=pastas_operacionais` e
  `node scripts/migrar-mensagens-enviadas.mjs --apply --retirar-array`.
