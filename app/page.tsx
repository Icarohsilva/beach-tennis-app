// app/page.tsx
import type { Metadata } from 'next'
import Link from 'next/link'
import Image from 'next/image'
import s from './landing.module.css'
import { BRAND } from '@/lib/brand'
import { WhatsAppChat } from './_landing/WhatsAppChat'
import { Reveal } from './_landing/Reveal'
import { LiveDemo } from './_landing/LiveDemo'
import { StickyCta } from './_landing/StickyCta'
import { QuadraViva } from './_landing/QuadraViva'
import { HeroStage } from './_landing/HeroStage'
import { LigaShowcase } from './_landing/LigaShowcase'
import { LigaSimulator } from './_landing/LigaSimulator'
import { WellhubStage } from './_landing/WellhubStage'
import { CheckIcon } from './_landing/CheckIcon'
import { Analytics } from './_landing/Analytics'
import { LegalFooterLinks } from '@/components/ui/LegalFooterLinks'
import { PLATFORM_PLAN } from '@/lib/billing/platformPlan'
import { classRuleHighlights } from '@/lib/landing/showcase'
import { CalendarClock, CreditCard, BadgeCheck, BarChart3, Trophy, MessagesSquare } from 'lucide-react'

// O preco sai de PLATFORM_PLAN, a mesma constante que monta o transaction_amount
// da preapproval no Mercado Pago (features/platform-billing/actions.ts). Antes
// disto a landing tinha "R$ 49,90" escrito na mao: mudar o plano no codigo
// deixava a vitrine anunciando um valor que o gateway nao cobrava mais.
const PRICE_MONTHLY = PLATFORM_PLAN.priceMonthly.toFixed(2).replace('.', ',')

export const metadata: Metadata = {
  // Canônico só aqui: no layout raiz ele valeria para toda página filha.
  alternates: { canonical: '/' },
}

const QUOTE =
  'O aplicativo ArenaHub salvou meus dias. Muito prático e fácil de manusear. Organizou minha agenda de aulas, facilitou os check-ins do Wellhub e TotalPass. O controle de presença, os créditos gerados. Tudo de bom. É um aplicativo completo. Recomendo demais.'

const INSTAGRAM_URL = 'https://www.instagram.com/arenahub.app/'
const YOUTUBE_URL = 'https://www.youtube.com/@arenahub-app'
const LINKEDIN_URL = 'https://www.linkedin.com/company/arenahub-app/'

export default function LandingPage() {
  // As duas regras de aula que os cards citam saem das constantes do app
  // (CANCELLATION_WINDOW_HOURS, AUTO_ENTRY_CUTOFF_HOURS), nunca digitadas: "5h"
  // escrito aqui continuaria prometendo 5h depois de a regra mudar.
  const [regraCancelamento, regraFila] = classRuleHighlights()
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: 'ArenaOrbi',
    applicationCategory: 'BusinessApplication',
    operatingSystem: 'Web',
    description:
      'Gestão de aulas, check-in, cobrança, torneios e Liga para arenas, academias e escolas esportivas.',
    offers: {
      '@type': 'Offer',
      price: PLATFORM_PLAN.priceMonthly,
      priceCurrency: 'BRL',
    },
  }

  return (
    <div className={s.page}>
      <Analytics />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      {/* NAV */}
      <nav className={s.nav}>
        <div className={`${s.wrap} ${s.navInner}`}>
          <div className={s.logo}>
            <Image
              src="/brand/arenahub-symbol-transparent.png"
              alt=""
              width={44}
              height={18}
              priority
              className={s.logoBadge}
            />
            <span className={s.wordmark}>{BRAND.wordmark.light}<span className={s.dot}>{BRAND.wordmark.gold}</span></span>
          </div>
          <div className={s.navlinks}>
            <a href="#liga">Liga</a>
            <a href="#parceiros">Parceiros</a>
            <a href="#rec">Recursos</a>
            <a href="#como">Como funciona</a>
            <a href="#preco">Preço</a>
            <a href="#faq">FAQ</a>
            <Link href="/login?next=/liga/duelos" className={s.navAluno} data-umami-event="link-duelos">Duelos</Link>
            <Link href="/arenas" className={s.navAluno} data-umami-event="link-sou-aluno">Sou aluno</Link>
          </div>
          <div className={s.navcta}>
            <a
              className={s.iconBtn}
              href={INSTAGRAM_URL}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Instagram do ArenaOrbi"
              title="Instagram"
            >
              <InstagramIcon />
            </a>
            <Link className={`${s.btn} ${s.btnGhost}`} href="/login">
              Entrar
            </Link>
            <Link className={`${s.btn} ${s.btnPrimary}`} href="/criar-academia" data-umami-event="cta-criar-conta-nav">
              Criar grátis
            </Link>
          </div>
        </div>
      </nav>

      {/* HERO */}
      <header className={s.hero}>
        {/* QuadraViva é a ÚNICA camada de fundo agora. Antes ela dividia o
            espaço com um gradiente e uma textura em cima dela, e três camadas
            competindo deixavam a quadra — que é a peça com significado, a mesma
            do convite impresso entregue nas arenas — indistinguível de ruído. */}
        <QuadraViva className={s.heroQuadra} />
        <div className={`${s.wrap} ${s.heroGrid}`}>
          <div className={s.heroCopy}>
            <h1 className={s.heroTitle}>
              Seu aluno abre o app todo dia.{' '}
              <span className={s.hl}>Mesmo sem aula.</span>
            </h1>
            <p className={s.heroSub}>
              Grade, cobrança, check-in e torneios num sistema só, com uma Liga que faz o
              aluno voltar, subir de divisão e trazer os amigos.
            </p>
            <div className={s.cluster}>
              <Link className={`${s.btn} ${s.btnPrimary} ${s.btnLg}`} href="/criar-academia" data-umami-event="cta-criar-conta-hero">
                Criar conta grátis
              </Link>
              <a className={`${s.btn} ${s.btnGhost} ${s.btnLg}`} href="#demo" data-umami-event="cta-ver-funcionando">
                Ver funcionando
              </a>
            </div>
            <div className={s.freebie}>
              <span className={s.freebieItem}><span className={s.check}><CheckIcon size={12} /></span> <b>1º mês grátis</b></span>
              <span className={s.freebieItem}><span className={s.check}><CheckIcon size={12} /></span> Migração acompanhada</span>
              <span className={s.freebieItem}><span className={s.check}><CheckIcon size={12} /></span> Wellhub e TotalPass</span>
            </div>
          </div>

          <HeroStage />
        </div>
      </header>

      {/* SPORTS / SOCIAL PROOF */}
      <div className={s.proof}>
        <div className={`${s.wrap} ${s.proofInner}`}>
          <span className={s.proofText}>Feito para</span>
          <span className={s.chip}>🎾 Beach Tennis</span>
          <span className={s.chip}>🟢 Padel</span>
          <span className={s.chip}>🏋️ CrossFit</span>
          <span className={s.chip}>🧘 Pilates</span>
          <span className={s.chip}>⚽ Futebol</span>
          <span className={s.chip}>➕ e mais</span>
        </div>
      </div>

      {/* DIFERENCIAL: Liga e torneios. Ocupa o lugar da antiga seção "Problema":
          a página fala do que o sistema FAZ, não do que a arena sofre sem ele. */}
      <section className={`${s.blk} ${s.blkFade}`} id="liga">
        <div className={s.wrap}>
          <div className={s.khead}>
            <div className={s.labelUp}>Liga e torneios</div>
            <h2>O aluno não volta por obrigação. Volta pra subir de divisão.</h2>
            <p>Presença vira ponto, ponto vira divisão e torneio vira história. Tudo na conta do aluno, dentro do mesmo app da sua arena.</p>
          </div>
          <Reveal>
            <LigaShowcase />
            <LigaSimulator />
          </Reveal>
        </div>
      </section>

      {/* PARCEIROS: Wellhub e TotalPass (a TotalPass foi homologada em 18/12/2026). A
          ilustração em 3D segue mostrando o Wellhub como exemplo do fluxo, que é o mesmo. */}
      <section className={s.blk} id="parceiros">
        <div className={s.wrap}>
          <div className={s.wellGrid}>
            <div className={s.wellCopy}>
              <div className={s.labelUp}>Wellhub e TotalPass</div>
              <h2>O check-in acontece no Wellhub ou na TotalPass. A presença aparece sozinha no ArenaOrbi.</h2>
              <ul className={s.wellList}>
                <li>O check-in do Wellhub ou da TotalPass vira presença na aula que o aluno reservou.</li>
                <li>Uma página só, a Parceiros, com os check-ins de cada um e os que chegaram sem aluno para vincular com um toque.</li>
                <li>Pendência baixada e meta contada, sem ninguém digitar.</li>
                <li>Arena sem a integração oficial? O aluno envia o print e o sistema lê em segundos.</li>
              </ul>
            </div>
            <Reveal>
              <WellhubStage />
            </Reveal>
          </div>
        </div>
      </section>

      {/* FEATURES */}
      <section className={s.blk} id="rec">
        <div className={s.wrap}>
          <div className={s.khead}>
            <div className={s.labelUp}>Recursos</div>
            <h2>Tudo num app só. Feito pra arena.</h2>
            <p>Não é ERP genérico adaptado. É construído pra quem vive de agenda cheia.</p>
          </div>
          <div className={s.featGrid}>
            <div className={s.feat}>
              <div className={s.featIc}><CalendarClock size={26} strokeWidth={2} /></div>
              <h3>Grade inteligente</h3>
              <p>Turmas recorrentes por nível e horário. {regraFila.label}, {regraFila.value} da aula.</p>
            </div>
            <div className={s.feat}>
              <div className={s.featIc}><CreditCard size={26} strokeWidth={2} /></div>
              <h3>Créditos &amp; reposição</h3>
              <p>{regraCancelamento.label}, {regraCancelamento.value} da aula. O crédito cai na conta do aluno e vale para repor.</p>
            </div>
            <div className={s.feat}>
              <div className={s.featIc}><BadgeCheck size={26} strokeWidth={2} /></div>
              <h3>Wellhub &amp; TotalPass</h3>
              <p>O check-in do parceiro vira presença na aula reservada, e quem reservou sem fazer check-in fica com pendência.</p>
            </div>
            <div className={s.feat}>
              <div className={s.featIc}><BarChart3 size={26} strokeWidth={2} /></div>
              <h3>Financeiro claro</h3>
              <p>Mensalidade por Pix ou cartão recorrente, aula avulsa cobrada na presença. A inadimplência fica num painel só.</p>
            </div>
            <div className={s.feat}>
              <div className={s.featIc}><Trophy size={26} strokeWidth={2} /></div>
              <h3>Torneios completos</h3>
              <p>Inscrição paga, lista de espera, planilha de camisas e classificação. Tudo no mesmo torneio.</p>
            </div>
            <div className={s.feat}>
              <div className={s.featIc}><MessagesSquare size={26} strokeWidth={2} /></div>
              <h3>Comunidade no app</h3>
              <p>Feed da arena com avisos fixados, fotos de torneio e elogios entre alunos.</p>
            </div>
          </div>
        </div>
      </section>

      {/* COMO FUNCIONA */}
      <section className={`${s.blk} ${s.blkAlt}`} id="como">
        <div className={s.wrap}>
          <div className={s.khead}>
            <div className={s.labelUp}>Como funciona</div>
            <h2>Da inscrição à primeira aula em 5 minutos.</h2>
          </div>
          <div className={s.steps}>
            <div className={s.step}>
              <div className={s.stepN}>1</div>
              <h3>Cria a conta</h3>
              <p>Cadastra a arena, os horários e os professores. A gente acompanha a montagem.</p>
            </div>
            <div className={s.step}>
              <div className={s.stepN}>2</div>
              <h3>Convida os alunos</h3>
              <p>Link único pra cada turma. Aluno baixa o app, escolhe a aula e tá dentro.</p>
            </div>
            <div className={s.step}>
              <div className={s.stepN}>3</div>
              <h3>Foca em jogar</h3>
              <p>O sistema cuida de agenda, cobrança e reposição. Você cuida da bola.</p>
            </div>
          </div>
        </div>
      </section>

      {/* DEMO INTERATIVO */}
      <section className={`${s.blk} ${s.blkFade}`} id="demo">
        <div className={s.wrap}>
          <div className={s.khead}>
            <div className={s.labelUp}>Veja rodando</div>
            <h2>A arena inteira num fluxo só.</h2>
            <p>Do agendamento ao dinheiro no painel, sem trocar de ferramenta.</p>
          </div>
          <LiveDemo />
        </div>
      </section>

      {/* DEPOIMENTO */}
      <section className={s.blk}>
        <div className={s.wrap}>
          <figure className={s.quote}>
            <blockquote>
              <p>{QUOTE}</p>
            </blockquote>
            <figcaption className={s.quoteWho}>
              <Image
                src="/landing/hudson-barros.png"
                alt="Logo da Academia Hudson Barros Beach Tennis"
                width={56}
                height={56}
                className={s.quoteLogo}
              />
              <span>
                Academia Hudson Barros
                <span className={s.quoteMeta}>Beach Tennis, Contagem/MG</span>
              </span>
            </figcaption>
          </figure>
        </div>
      </section>

      {/* PRICING */}
      <section className={s.blk} id="preco">
        <div className={s.wrap}>
          <div className={s.khead}>
            <div className={s.labelUp}>Preço</div>
            <h2>Um preço. Sem pegadinha.</h2>
            <p>Sem taxa por aluno. Sem cobrança por funcionalidade. Sem surpresa na fatura.</p>
          </div>
          <div className={s.priceCard}>
            <div className={s.priceBadge}>1º mês grátis</div>
            <h2>Arena profissional</h2>
            <div className={s.priceBig}>R$ {PRICE_MONTHLY}<small> /mês</small></div>
            <p>Depois do mês grátis. Cancele quando quiser.</p>
            <div className={s.priceFeats}>
              <span className={s.priceFeat}><CheckIcon size={13} /> Alunos ilimitados</span>
              <span className={s.priceFeat}><CheckIcon size={13} /> Turmas ilimitadas</span>
              <span className={s.priceFeat}><CheckIcon size={13} /> Wellhub &amp; TotalPass</span>
              <span className={s.priceFeat}><CheckIcon size={13} /> Torneios</span>
              <span className={s.priceFeat}><CheckIcon size={13} /> Pix automático</span>
              <span className={s.priceFeat}><CheckIcon size={13} /> Suporte por WhatsApp</span>
            </div>
            <Link className={`${s.btn} ${s.btnPrimary} ${s.btnLg}`} href="/criar-academia" data-umami-event="cta-criar-conta-preco">
              Criar conta grátis
            </Link>
            <p className={s.priceFinePrint}>
              Preço promocional de lançamento. Reajustes futuros seguem o critério do{' '}
              <Link href="/legal/contrato-assinatura-saas">Contrato de Assinatura</Link>, sempre com
              aviso prévio.
            </p>
          </div>
        </div>
      </section>

      {/* PLATAFORMA: so o que o codigo prova */}
      <section className={s.platform} data-platform-band>
        <div className={s.wrap}>
          <div className={s.platformInner}>
            <div className={s.platformTitle}>Feito pra operar de verdade</div>
            <ul className={s.platformList}>
              <li><CheckIcon /> Dados separados por arena</li>
              <li><CheckIcon /> Check-in Wellhub e TotalPass por webhook</li>
              <li><CheckIcon /> Mercado Pago e Pix</li>
              <li><CheckIcon /> Planilhas de torneio (.xlsx)</li>
            </ul>
            <a className={s.platformLink} href="#legal">Termos e privacidade</a>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section className={`${s.blk} ${s.blkAlt}`} id="faq">
        <div className={s.wrap}>
          <div className={s.khead}>
            <div className={s.labelUp}>Perguntas</div>
            <h2>Antes de criar a conta.</h2>
          </div>
          <div className={s.faq}>
            <details className={s.faqItem}>
              <summary>Preciso instalar alguma coisa?</summary>
              <p>Não. Funciona em qualquer celular ou computador, direto pelo navegador. Tem versão para instalar como app (PWA) se você quiser.</p>
            </details>
            <details className={s.faqItem}>
              <summary>E se eu desistir? Cobra cancelamento?</summary>
              <p>Zero taxa de cancelamento. Você cancela com um clique no painel. Seus dados continuam disponíveis por um período após o cancelamento. Para reativar ou solicitar exportação, é só falar com a gente.</p>
            </details>
            <details className={s.faqItem}>
              <summary>Funciona pra qualquer modalidade?</summary>
              <p>Sim. Beach tennis, padel, futevôlei, crossfit, pilates, funcional, futebol, luta e mais. Qualquer academia ou escola que dá aulas e tem alunos.</p>
            </details>
            <details className={s.faqItem}>
              <summary>Como funciona o Wellhub e TotalPass?</summary>
              <p>A gente recebe o check-in direto deles. Não tem fila na recepção, não tem digitação de matrícula. Plugar e usar.</p>
            </details>
            <details className={s.faqItem}>
              <summary>E se eu já tenho alunos cadastrados em outro lugar?</summary>
              <p>A gente monta a sua arena junto com você: turmas, horários e planos. Os alunos entram pelo seu link no ritmo deles. O histórico começa no ArenaOrbi no dia da virada.</p>
            </details>
            <details className={s.faqItem}>
              <summary>Meus alunos vão conseguir usar sozinhos?</summary>
              <p>Sim. O aluno recebe um link, entra em segundos e já vê as aulas, créditos e o próximo torneio. Sem manual, sem treinamento. É feito pra quem só quer jogar.</p>
            </details>
            <details className={s.faqItem}>
              <summary>Funciona sem internet boa no local?</summary>
              <p>Funciona. O app é leve e o check-in do Wellhub/TotalPass chega direto pra gente. Mesmo com sinal fraco no local, a presença é registrada sem fila na recepção.</p>
            </details>
          </div>
        </div>
      </section>

      {/* FINAL CTA */}
      <section className={s.finalCta} data-final-cta>
        <div className={s.finalCtaBg} />
        <div className={s.wrap}>
          <h2>Sua arena lotada começa hoje.</h2>
          <p>1º mês grátis e a gente acompanha a montagem. Depois é só ver a agenda encher.</p>
          <div className={s.cluster}>
            <Link className={`${s.btn} ${s.btnPrimary} ${s.btnLg}`} href="/criar-academia" data-umami-event="cta-criar-conta-final">
              Criar conta grátis
            </Link>
            <a
              className={`${s.btn} ${s.btnGhost} ${s.btnLg}`}
              href={`https://wa.me/5531996313913?text=${encodeURIComponent('Olá! Vim pelo site do ArenaOrbi e queria conversar.')}`}
              data-umami-event="cta-whatsapp-final"
              target="_blank"
              rel="noopener noreferrer"
            >
              Falar com a gente
            </a>
          </div>
        </div>
      </section>

      {/* FOOTER */}
      <footer className={s.footer}>
        <div className={`${s.wrap} ${s.footerInner}`}>
          <div className={s.footerLeft}>
            <div className={s.logo} style={{ fontSize: 16 }}>
              <Image
                src="/brand/arenahub-symbol-transparent.png"
                alt=""
                width={38}
                height={16}
                className={s.logoBadge}
              />
              <span className={s.wordmark}>{BRAND.wordmark.light}<span className={s.dot}>{BRAND.wordmark.gold}</span></span>
            </div>
            <span>© 2026 · arenahub.website</span>
          </div>
          <div className={s.footerSocials}>
            <a
              className={`${s.footerSoc} ${s.ig}`}
              href={INSTAGRAM_URL}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Instagram"
              title="Instagram"
            >
              <InstagramIcon />
            </a>
            <a
              className={`${s.footerSoc} ${s.yt}`}
              href={YOUTUBE_URL}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="YouTube"
              title="YouTube"
            >
              <YouTubeIcon />
            </a>
            <a
              className={`${s.footerSoc} ${s.li}`}
              href={LINKEDIN_URL}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="LinkedIn"
              title="LinkedIn"
            >
              <LinkedInIcon />
            </a>
            <a
              className={`${s.footerSoc} ${s.wa}`}
              href={`https://wa.me/5531996313913?text=${encodeURIComponent('Olá! Vim pelo site do ArenaOrbi.')}`}
              data-umami-event="link-whatsapp-rodape"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="WhatsApp"
              title="WhatsApp"
            >
              <WhatsAppIconSmall />
            </a>
          </div>
        </div>
        <div className={s.wrap}>
          <p className={s.footerAluno}>
            Joga em uma arena? <Link href="/arenas" data-umami-event="link-sou-aluno-rodape">Encontre a sua</Link>
            {' · '}
            Quer desafiar alguém? <Link href="/login?next=/liga/duelos" data-umami-event="link-duelos-rodape">Entre nos Duelos</Link>
          </p>
        </div>
        <div className={s.wrap} id="legal">
          <LegalFooterLinks className="mt-4" />
        </div>
      </footer>

      {/* Floating chat WhatsApp */}
      <WhatsAppChat />
      <StickyCta />
    </div>
  )
}

function InstagramIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="2" y="2" width="20" height="20" rx="5" ry="5" />
      <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
      <line x1="17.5" y1="6.5" x2="17.51" y2="6.5" />
    </svg>
  )
}

function YouTubeIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.376.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.376-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814ZM9.545 15.568V8.432L15.818 12l-6.273 3.568Z" />
    </svg>
  )
}

function LinkedInIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286ZM5.337 7.433a2.062 2.062 0 1 1 0-4.124 2.062 2.062 0 0 1 0 4.124ZM7.114 20.452H3.558V9h3.556v11.452ZM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003Z" />
    </svg>
  )
}

function WhatsAppIconSmall() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413Z" />
    </svg>
  )
}
