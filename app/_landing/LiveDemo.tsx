'use client'
// app/_landing/LiveDemo.tsx
//
// O visitante faz o fluxo em vez de assistir: o dono cria a turma, o aluno
// agenda, o check-in do Wellhub vira presença e o Pix cai no painel. Cada passo
// só abre com o anterior feito, na ordem em que o sistema trabalha de verdade.
// Os dados são de exemplo, e a tela diz isso. Não anda sozinho: quem decide o
// ritmo é quem clica.
import { useState } from 'react'
import s from './live-demo.module.css'
import { CheckIcon } from './CheckIcon'

const STEPS = [
  { k: 'Dono cria a turma', d: 'Grade recorrente por nível e horário' },
  { k: 'Aluno agenda', d: 'Pelo celular, em segundos' },
  { k: 'Check-in automático', d: 'Wellhub e TotalPass, sem fila' },
  { k: 'Dinheiro no painel', d: 'Você sabe quanto entra' },
]

interface ClassRow {
  id: string
  title: string
  when: string
  spots: number
}

const NEW_CLASS: ClassRow = { id: 'func', title: 'Funcional · Turma A', when: 'Ter 19:00 às 20:00 · Espaço 1', spots: 8 }
const OTHER_CLASSES: ClassRow[] = [
  { id: 'beach', title: 'Beach Tennis · Iniciante', when: 'Ter 19:00 · Espaço 2', spots: 2 },
  { id: 'padel', title: 'Padel · Intermediário', when: 'Qua 20:00 · Espaço 3', spots: 1 },
]

function spotsLabel(n: number): string {
  if (n <= 0) return 'lotada'
  if (n === 1) return 'resta 1 vaga'
  return `restam ${n} vagas`
}

export function LiveDemo() {
  const [active, setActive] = useState(0)
  const [created, setCreated] = useState(false)
  const [bookedId, setBookedId] = useState<string | null>(null)
  const [checkedIn, setCheckedIn] = useState(false)
  const [paid, setPaid] = useState(false)

  const classes = created ? [NEW_CLASS, ...OTHER_CLASSES] : OTHER_CLASSES
  const booked = classes.find((c) => c.id === bookedId) ?? null
  const done = [created, bookedId !== null, checkedIn, paid]
  const progress = done.some(Boolean)

  function reset() {
    setActive(0)
    setCreated(false)
    setBookedId(null)
    setCheckedIn(false)
    setPaid(false)
  }

  const next = active < STEPS.length - 1 && done[active] ? (
    <button type="button" className={s.next} onClick={() => setActive(active + 1)}>
      Próximo: {STEPS[active + 1].k}
    </button>
  ) : null

  return (
    <div className={s.demo}>
      <div className={s.window}>
        <div className={s.bar}>
          <span className={s.tdot} /><span className={s.tdot} /><span className={s.tdot} />
          <span className={s.url}>app.arenahub.website</span>
        </div>

        <div className={s.stage}>
          {active === 0 && (
            <div className={s.screen} key="s0">
              <div className={s.scLabel}>Painel da arena · Grade</div>
              <div className={s.days}>
                {['Seg', 'Ter', 'Qua', 'Qui', 'Sex'].map((d, i) => (
                  <span key={d} className={`${s.day} ${i === 1 ? s.dayOn : ''}`}>{d}</span>
                ))}
              </div>
              {created ? (
                <div className={`${s.card} ${s.cardNew}`}>
                  <div>
                    <div className={s.cTitle}>{NEW_CLASS.title}</div>
                    <div className={s.cSub}>{NEW_CLASS.when}</div>
                  </div>
                  <span className={s.okTag}>+ Turma criada</span>
                </div>
              ) : (
                <button
                  type="button"
                  className={s.action}
                  data-umami-event="demo-criar-turma"
                  onClick={() => setCreated(true)}
                >
                  Criar turma Funcional · Turma A
                </button>
              )}
              {next}
            </div>
          )}

          {active === 1 && (
            <div className={s.screen} key="s1">
              <div className={s.scLabel}>App do aluno · Aulas</div>
              {!created ? (
                <div className={s.hintRow}>Crie a turma no passo 1 para ela aparecer na agenda do aluno.</div>
              ) : (
                <>
                  {classes.map((c) => {
                    const isBooked = bookedId === c.id
                    const spots = c.spots - (isBooked ? 1 : 0)
                    return (
                      <div key={c.id} className={`${s.card} ${isBooked ? s.cardNew : ''}`}>
                        <div className={s.cText}>
                          <div className={s.cTitle}>{c.title}</div>
                          <div className={s.cSub}>{c.when} · {spotsLabel(spots)}</div>
                        </div>
                        {isBooked ? (
                          <span className={s.okTag}>Agendado <CheckIcon size={12} /></span>
                        ) : bookedId === null ? (
                          <button
                            type="button"
                            className={s.mini}
                            aria-label={`Agendar ${c.title}`}
                            data-umami-event="demo-agendar"
                            onClick={() => setBookedId(c.id)}
                          >
                            Agendar
                          </button>
                        ) : null}
                      </div>
                    )
                  })}
                  {booked && <div className={s.hintRow}>1 crédito usado, reposição liberada se cancelar a tempo.</div>}
                </>
              )}
              {next}
            </div>
          )}

          {active === 2 && (
            <div className={s.screen} key="s2">
              <div className={s.scLabel}>Recepção · Check-in</div>
              {!booked ? (
                <div className={s.hintRow}>O aluno precisa agendar no passo 2 antes de chegar na quadra.</div>
              ) : (
                <>
                  <div className={s.card}>
                    <div className={s.cText}>
                      <div className={s.cTitle}>Maria Souza</div>
                      <div className={s.cSub}>{booked.title}</div>
                    </div>
                    {checkedIn && <span className={s.okTag}>Presença confirmada</span>}
                  </div>
                  {checkedIn ? (
                    <div className={s.hintRow}>via Wellhub, 18:57. Sem fila, sem digitar matrícula.</div>
                  ) : (
                    <button
                      type="button"
                      className={s.action}
                      data-umami-event="demo-checkin-wellhub"
                      onClick={() => setCheckedIn(true)}
                    >
                      Simular check-in Wellhub
                    </button>
                  )}
                </>
              )}
              {next}
            </div>
          )}

          {active === 3 && (
            <div className={s.screen} key="s3">
              <div className={s.scLabel}>Painel · Financeiro</div>
              {!checkedIn ? (
                <div className={s.hintRow}>Falta a presença no passo 3 para a mensalidade aparecer.</div>
              ) : paid ? (
                <>
                  <div className={s.finRow}>
                    <div className={s.finBig}>R$ 180</div>
                    <div className={s.finLbl}>entrou hoje</div>
                  </div>
                  <div className={s.bars}>
                    <span style={{ height: '40%' }} /><span style={{ height: '65%' }} />
                    <span style={{ height: '52%' }} /><span style={{ height: '80%' }} />
                    <span style={{ height: '70%' }} /><span style={{ height: '95%' }} />
                  </div>
                  <div className={s.hintRow}>Mensalidade da Maria baixada sozinha. Inadimplência: 0 em aberto.</div>
                </>
              ) : (
                <>
                  <div className={s.hintRow}>Presença de hoje: 1. Mensalidade da Maria aguardando.</div>
                  <button
                    type="button"
                    className={s.action}
                    data-umami-event="demo-receber-pix"
                    onClick={() => setPaid(true)}
                  >
                    Receber Pix da mensalidade
                  </button>
                </>
              )}
              {next}
            </div>
          )}

          {progress && (
            <button type="button" className={s.reset} onClick={reset}>
              Recomeçar
            </button>
          )}
        </div>
        <div className={s.caption}>Dados de exemplo. Clique nos botões para percorrer o fluxo.</div>
      </div>

      <div className={s.steps}>
        {STEPS.map((st, i) => (
          <button
            key={st.k}
            type="button"
            className={`${s.step} ${active === i ? s.stepOn : ''}`}
            onClick={() => setActive(i)}
            aria-label={`Passo ${i + 1}: ${st.k}`}
            aria-current={active === i ? 'step' : undefined}
          >
            <span className={s.stepNum}>{done[i] ? <CheckIcon size={14} /> : i + 1}</span>
            <span className={s.stepText}>
              <strong>{st.k}</strong>
              <em>{st.d}</em>
            </span>
          </button>
        ))}
      </div>
    </div>
  )
}
