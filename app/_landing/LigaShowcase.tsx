// app/_landing/LigaShowcase.tsx
import s from './liga-showcase.module.css'
import { ligaDivisions, ligaPointRows, showcaseMedalLabels } from '@/lib/landing/showcase'

/**
 * O diferencial da página em uma placa: o que faz o aluno voltar.
 *
 * Quatro peças, uma só placa: a escada de divisões, o extrato de pontos, as
 * medalhas e a chave de um torneio. A chave entra como PEÇA e não como seção
 * própria, porque o argumento é que torneio e Liga são o mesmo sistema: entrar
 * e vencer pontuam, e é isso que a página diz.
 *
 * Todo número e todo rótulo sai de lib/landing/showcase.ts, que importa as
 * constantes que o app roda. Nada de ponto digitado aqui: quando o motor mudar
 * um peso, esta placa muda junto, em vez de continuar prometendo o antigo.
 *
 * O recesso (--well) é só nos nichos de leitura, e os blocos clicáveis sobem. Se
 * tudo tem relevo, nada tem relevo.
 */

// A divisão que a vitrine destaca como "a do aluno". É ilustração: a escada
// inteira aparece, e destacar uma degrau dá a ela direção de subida.
const DIVISAO_EM_DESTAQUE = 'ouro'

export function LigaShowcase() {
  const divisoes = ligaDivisions()
  const pontos = ligaPointRows()
  const medalhas = showcaseMedalLabels(3)

  return (
    <div className={s.board}>
      {/* Escada */}
      <div className={`${s.card} ${s.ladderCard}`}>
        <h3 className={s.cardTitle}>A escada</h3>
        <p className={s.cardSub}>No fechamento da temporada, quem soma mais sobe de divisão.</p>
        <ol className={s.ladder}>
          {divisoes.map((d, i) => (
            <li
              key={d.key}
              className={`${s.step} ${d.key === DIVISAO_EM_DESTAQUE ? s.stepOn : ''}`}
              // A altura sobe com a posição: a escada é lida como escada antes
              // de ser lida como lista.
              style={{ height: `${44 + i * 22}px` }}
            >
              <span className={s.stepLabel}>{d.label}</span>
            </li>
          ))}
        </ol>
      </div>

      {/* Extrato de pontos */}
      <div className={`${s.card} ${s.pointsCard}`}>
        <h3 className={s.cardTitle}>Como o ponto entra</h3>
        <p className={s.cardSub}>Aparecer vale mais do que mexer no app.</p>
        <ul className={s.points}>
          {pontos.map((p) => (
            <li key={p.label} className={s.pointRow}>
              <span className={s.pointLabel}>{p.label}</span>
              <span className={s.pointValue}>+{p.points}</span>
            </li>
          ))}
        </ul>
      </div>

      {/* Medalhas */}
      <div className={`${s.card} ${s.medalsCard}`}>
        <h3 className={s.cardTitle}>Medalhas</h3>
        <p className={s.cardSub}>Por constância. Não valem ponto, valem orgulho.</p>
        <ul className={s.medals}>
          {medalhas.map((m) => (
            <li key={m} className={s.medal}>
              <span className={s.medalIc} aria-hidden="true" />
              {m}
            </li>
          ))}
        </ul>
      </div>

      {/* Chave de torneio */}
      <div className={`${s.card} ${s.bracketCard}`}>
        <h3 className={s.cardTitle}>Torneios na mesma conta</h3>
        <p className={s.cardSub}>Chave, placar e classificação. Entrar e vencer pontuam na Liga.</p>
        <div className={s.bracket}>
          <div className={s.semis}>
            <div className={s.match}>
              <div className={`${s.team} ${s.teamWin}`}><span>Marina e Duda</span><b>6</b></div>
              <div className={s.team}><span>Rafa e Beto</span><b>3</b></div>
            </div>
            <div className={s.match}>
              <div className={s.team}><span>Lia e Caio</span><b>2</b></div>
              <div className={`${s.team} ${s.teamWin}`}><span>Nina e Téo</span><b>6</b></div>
            </div>
          </div>
          <div className={s.final}>
            <div className={s.finalTag}>Final</div>
            <div className={s.match}>
              <div className={s.team}><span>Marina e Duda</span><b>·</b></div>
              <div className={s.team}><span>Nina e Téo</span><b>·</b></div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
