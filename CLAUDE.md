# CLAUDE.md — Portal de Repasse (Morar)

Diretrizes obrigatórias para toda sessão de trabalho neste projeto.

## 1. Identidade e Design System Morar

**Regra obrigatória para toda tela, aba, modal ou painel, existente ou novo.**

### Cores (tokens em `tailwind.config.ts`)

| Token | Valor | Uso |
|---|---|---|
| `morar-bg` | `#F7F9F8` | Fundo de todas as páginas e painéis |
| `morar-primary` | `#006B3F` | Cor primária |
| `morar-hover` | `#004F32` | Hover da primária |
| `morar-support` | `#14915B` | Verde de apoio |
| `morar-soft` | `#F3FAF6` | Fundo suave (cabeçalhos, hover) |
| `morar-tint` | `#E5F3EB` | Badges, fundo de ícones, anel de foco |
| `morar-border` | `#E2E8E5` | Borda dos cards |
| `morar-field` | `#DCE3DF` | Borda de inputs, selects, botões e pílulas |
| `morar-panel` | `#F8FAF9` | Cabeçalho, rodapé e barra de resumo dos cards |
| `morar-divider` | `#E8ECEA` | Divisórias internas dos cards |

### Classes prontas (em `src/app/globals.css`)

Use a classe ou o componente; não recrie o estilo com utilitários soltos.

| Elemento | Como usar | Padrão |
|---|---|---|
| Card, container, tabela | `.surface-card` | branco, borda `morar-border`, radius `12px`, sombra `0 1px 4px rgba(0,0,0,.04)` |
| Cabeçalho de card/seção | `.card-header` | `morar-panel`, borda inferior `morar-divider` |
| Rodapé de card | `.card-footer` | `morar-panel`, borda superior, `text-xs text-[#5A6560]` |
| Rótulo de seção/bloco | `.section-label` | `text-[11px]` bold, maiúsculas, `tracking-wider`, verde |
| Etiqueta | `.badge` + `.badge-alerta` (âmbar: SLA, pendência) ou `.badge-critico` (rosado: meta, exclusão) | pílula `text-[11px]` semibold |
| Botão primário | `.btn-primary` ou `<Botao tom="verde">` | `36px`, radius `8px`, `text-[13px]` semibold, verde (hover `#004F32`) |
| Botão secundário | `.btn-secondary` ou `<Botao tom="editar">` | `36px`, branco, borda `morar-field`, texto `#1F2937` |
| Filtro rápido / aba | `.pill` + `.pill-ativa` ou `.pill-inativa` | `36px`, `text-[13px]` medium; inativa branca com texto `#374151` |
| Input, select, textarea | `.input-field` | `36px` (`40px` no login), `text-[13px]`, borda `morar-field`, foco verde; select já tem seta única |
| Valor em destaque | `.input-field.input-destaque` | borda e texto verdes sobre `morar-soft` (Colaborador, Próxima etapa) |
| Header superior | `<Cabecalho>` (`components/layout/Cabecalho.tsx`) | branco, borda inferior, badge 36px com o logo, "Portal de Repasse" |
| Seção que abre e fecha | `<Secao>` (`components/admin/ui.tsx`) | já aplica card + cabeçalho |
| Modal | `<Modal>` (`components/ui/Modal.tsx`) | já aplica card + cabeçalho |

Card com cabeçalho ou rodapé precisa de `overflow-hidden`:

```tsx
<section className="surface-card overflow-hidden">
  <h2 className="card-header section-label">Título do bloco</h2>
  <div className="p-4 sm:p-5">…</div>
  <footer className="card-footer">…</footer>
</section>
```

### Tipografia

- Títulos, cabeçalhos e destaques: Montserrat 600/700. Textos, tabelas e inputs: Inter 400/500/600.
- Tamanho base: `15px`.
- Texto: `ink-primary` `#252B27`, `ink-secondary` `#626A65`, `ink-muted` `#7B837E`, branco sobre verde.
- Status: sucesso `#168653`, alerta `#D69A24`, erro `#C94343`, info `#3478A8` (`status-*`).

### Gerais

- Toda tela deve ser 100% responsiva: mobile-first, conferida também no desktop.
- Conteúdo com no máximo `1280px`, padding lateral `24px` (`16px` no celular); espaçamento em múltiplos de `4px`.
- Ícones: `lucide-react` outline, `strokeWidth` entre 1.75 e 2. Não arredondar tudo em pílula.
- Favicon e logos oficiais em `public/`, declarados em `src/app/layout.tsx`.
- Modo escuro: as classes acima já têm a variante; elementos novos precisam de `dark:`.
- Referência complementar: `design-system/`. Em caso de divergência, vale esta seção.

## 2. Segurança do banco de dados (Firestore)

- Nunca apagar, resetar ou sobrescrever coleções existentes em produção sem backup explícito.
- Nunca publicar alterações em `firestore.rules` sem autorização expressa do Dono. Alterações ficam
  prontas no repositório até lá (`npm run deploy:rules` é publicação).
- `localhost`, homologação e produção usam o **mesmo** Firestore: qualquer gravação de teste é real.
  Scripts em `scripts/` que alteram dados: rodar primeiro sem `--apply`, quando houver essa opção, e
  ler o script antes.

## 3. Fluxo obrigatório em 3 camadas

Nunca avançar de camada sem aprovação explícita.

### Camada 1 — `localhost` / branch de feature
- Toda alteração é desenvolvida localmente, validada com `npm run build` sem erros e testada no
  navegador antes de qualquer push.
- Nunca commitar nem dar push sem aprovação explícita.

### Camada 2 — branch fixa `homologacao` (só após aprovar o local)
```bash
git fetch origin && git checkout -B homologacao origin/main && git merge <branch-local>
git push -u origin homologacao --force-with-lease
git checkout <branch-local>
```
Informar **exclusivamente** o link fixo oficial:
https://portal-repasse-git-homologacao-calazans1.vercel.app
(nunca exibir links temporários com hash).

### Camada 3 — `main` / produção (só após aprovar a homologação)
Fazer merge de `homologacao` na `main`, enviar para `origin main` e sincronizar `homologacao`.

## 4. Autenticação e gestão

Consultar a Skill oficial `app-morar` sempre que evoluir telas de login, cadastro, permissões ou
administração (começar por `SKILL_APP_MORAR.md`). Ela fica fora deste repositório, em
`OneDrive/Rafael/Claude/Skills/Skill app-morar`.

No código: cargos e permissões em `src/lib/auth/cargos.ts`; menus da barra lateral em
`src/lib/auth/menus.ts` (rota nova no painel precisa entrar lá para ter proteção de acesso).

## 5. Notas práticas

- Este repositório é **público** no GitHub: nada de credenciais, `.env.local` ou dados de clientes em
  arquivos versionados.
- Antes do `npm run build`, parar o servidor de desenvolvimento e apagar `.next`. Falha ao baixar as
  fontes do Google (`next/font`) costuma passar ao repetir.
