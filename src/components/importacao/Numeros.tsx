/** Os totais em destaque da conferência e do resultado. */
export function Numeros({ itens }: { itens: [rotulo: string, valor: number][] }) {
  return (
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {itens.map(([rotulo, valor]) => (
        <div key={rotulo} className="rounded-[8px] border border-morar-divider bg-morar-soft p-3 dark:border-white/10 dark:bg-white/5">
          <dt className="text-xs text-ink-secondary dark:text-white/70">{rotulo}</dt>
          <dd className="text-2xl font-bold tabular-nums text-morar-primary dark:text-brand-300">{valor}</dd>
        </div>
      ))}
    </dl>
  );
}
