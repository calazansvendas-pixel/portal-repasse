# Portal de Repasse — Morar

Portal interno da Morar Construtora e Incorporadora. Hoje ele tem três partes:

- **Login e cadastro** — cada pessoa cria a própria conta, que nasce pendente até ser aprovada.
- **Painel do Administrador** — aprovação de acessos, cargos, hierarquia, permissões, catálogo de
  empreendimentos e parâmetros comerciais.
- **Painel das 26 Etapas** — para cada etapa do repasse: quem cuida, o que fazer, próxima etapa e a
  mensagem para o corretor (somente copiar e colar; nada é enviado automaticamente).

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
    server/        acesso ao Firestore pelas rotas de API
    hooks/         leitura de dados na tela
    services/      montagem das mensagens e roteamento por etapa
```
