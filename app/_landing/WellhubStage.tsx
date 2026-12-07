// app/_landing/WellhubStage.tsx
import s from './wellhub-stage.module.css'

/**
 * A integração com o Wellhub, em 3D: duas placas empilhadas no espaço. Em cima, o
 * check-in que o aluno faz no app do parceiro; embaixo, o painel de presença da
 * arena, onde ele já aparece marcado. A placa de cima projeta sombra na de baixo,
 * que é o que diz "uma está sobre a outra" sem precisar de legenda.
 *
 * O ESTADO EM REPOUSO CONTA A HISTÓRIA SOZINHO. Quem desliga o movimento (ou abre
 * no celular, onde o 3D também sai) vê o check-in já chegado: "Check-in
 * confirmado" em cima, "presente via Wellhub" embaixo. A animação é só o trajeto
 * decorativo entre as duas; se ela sumir, nada do argumento some junto.
 *
 * O nome "Wellhub" é texto, dentro de um slot já dimensionado
 * (data-logo-slot). Não há arquivo oficial do logo no repositório e desenhar um
 * falso seria pior que não ter: quando o arquivo chegar, troca-se o conteúdo do
 * slot por um <Image> sem mexer no layout.
 */
export function WellhubStage() {
  return (
    <div className={s.stage}>
      <div className={s.scene}>
        {/* Sombra que a placa de cima projeta na de baixo. */}
        <div className={s.shadow} aria-hidden="true" />

        {/* Placa de baixo: o painel de presença da arena. */}
        <div className={`${s.plate} ${s.plateB}`}>
          <div className={s.plateHead}>
            <span className={s.plateTitle}>Presença da turma</span>
            <span className={s.plateMeta}>Beach Tennis · 18:00</span>
          </div>
          <ul className={s.roll}>
            <li className={`${s.person} ${s.personNew}`}>
              <span className={s.avatar}>M</span>
              <span className={s.personName}>Marina</span>
              <span className={s.tagWell}>presente via Wellhub</span>
            </li>
            <li className={s.person}>
              <span className={s.avatar}>R</span>
              <span className={s.personName}>Rafa</span>
              <span className={s.tagOk}>presente</span>
            </li>
            <li className={s.person}>
              <span className={s.avatar}>D</span>
              <span className={s.personName}>Duda</span>
              <span className={s.tagWait}>aguardando</span>
            </li>
          </ul>
        </div>

        {/* O trajeto do check-in: decorativo, some em repouso. */}
        <div className={s.chip} aria-hidden="true">
          Check-in
        </div>

        {/* Placa de cima: o check-in no app do parceiro. */}
        <div className={`${s.plate} ${s.plateA}`}>
          <div className={s.plateHead}>
            <span className={s.logoSlot} data-logo-slot="wellhub">
              Wellhub
            </span>
            <span className={s.plateMeta}>agora</span>
          </div>
          <div className={s.confirm}>
            <span className={s.confirmDot} aria-hidden="true" />
            <div>
              <div className={s.confirmTitle}>Check-in confirmado</div>
              <div className={s.confirmSub}>Marina entrou às 18:02</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
