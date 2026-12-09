// features/retrospectiva/OrgRetroView.tsx
// A Retrospectiva da arena na tela do dono: os cartões que ele pode postar, em grade, e os
// alunos mais assíduos.
//
// É uma GRADE de cartões parados, e não o deck da tela do aluno: o dono quer ver todos de
// uma vez e escolher quais postar, sem esperar o relógio passar de um para o outro. Cada
// cartão leva o seu "Compartilhar" embaixo (fora da caixa do cartão), e o que sai dele é a
// imagem da arena (`scope="arena"`), nunca a do aluno.
//
// Nome de aluno só existe na lista "Mais assíduos" (tela do dono). Os cartões vêm de
// `buildOrgCards`, que recebe só números, então nem a tela nem a imagem os carregam.
import type { OrgRetro } from './loaders'
import { RetroCardView } from './RetroCardView'
import { ShareCardButton } from './ShareCardButton'

export function OrgRetroView({ data }: { data: OrgRetro }) {
  return (
    <div className="space-y-8">
      {/* `grid-cols-1` e `min-w-0`: sem eles a coluna implícita cresce até o conteúdo mais
          largo (um nome de turma comprido) e empurra a página além dos 320 px. */}
      <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {data.cards.map((card) => (
          <li key={card.kind} className="min-w-0 space-y-3">
            {/* O cartão preenche a altura da caixa (`h-full`), então ela precisa de altura
                definida: 9:16 é a proporção da imagem. `layout="grid"` dimensiona o conteúdo
                pela largura do cartão, de modo que nada passe da caixa e seja cortado. */}
            <div className="relative aspect-[9/16] min-w-0 overflow-hidden rounded-2xl border border-surface-border">
              <RetroCardView card={card} animate={false} layout="grid" />
            </div>
            <ShareCardButton kind={card.kind} scope="arena" />
          </li>
        ))}
      </ul>

      {data.topStudents.length > 0 ? (
        <section aria-labelledby="retro-mais-assiduos" className="space-y-3">
          <h2 id="retro-mais-assiduos" className="text-sm font-extrabold uppercase tracking-wide text-white">
            Mais assíduos
          </h2>
          <ol aria-labelledby="retro-mais-assiduos" className="space-y-2">
            {data.topStudents.map((student, i) => (
              <li
                // O índice entra na chave: dois alunos podem ter o mesmo nome.
                key={`${i}-${student.name}`}
                className="flex items-center gap-3 rounded-xl border border-surface-border bg-surface-card px-4 py-3"
              >
                <span aria-hidden="true" className="w-5 shrink-0 text-sm font-bold tabular-nums text-brand-400">
                  {i + 1}
                </span>
                <span className="min-w-0 flex-1 break-words text-sm font-semibold text-white">{student.name}</span>
                <span className="shrink-0 text-sm tabular-nums text-slate-400">
                  {student.treinos} {student.treinos === 1 ? 'treino' : 'treinos'}
                </span>
              </li>
            ))}
          </ol>
        </section>
      ) : null}
    </div>
  )
}
