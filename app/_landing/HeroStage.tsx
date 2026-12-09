// app/_landing/HeroStage.tsx
import Image from 'next/image'
import s from './hero-stage.module.css'

/**
 * O palco do hero: a foto da quadra ao fundo, a placa do painel da arena em
 * cima dela, o celular do aluno atravessando a aresta inferior-esquerda da
 * placa e dois cartões-satélite cruzando a superior-direita.
 *
 * A profundidade aqui NÃO vem da sombra. Vem da sobreposição: o celular e os
 * satélites cruzam a borda da placa, e um objeto que tapa parte de outro é lido
 * como "está na frente" antes de qualquer sombra ser processada. A sombra
 * (--lift-3) confirma o que a sobreposição já disse. Era isso que faltava no
 * hero antigo, onde o celular flutuava sozinho num fundo com emojis: nada tapava
 * nada, então nada tinha camada.
 *
 * As duas superfícies também são o argumento da página em uma imagem: a arena
 * vê a placa (painel, dinheiro, chamada) e o aluno vê o celular. Um sistema,
 * dois lados.
 */
export function HeroStage() {
  return (
    <div className={s.stage}>
      <div className={s.photo}>
        <Image
          src="/landing/hero.jpg"
          alt=""
          fill
          priority
          // 1600x1067 servido cru é o maior item da página para quem abre o
          // link no 4G da arena. `sizes` faz o next/image entregar a largura
          // que a tela realmente usa, e abaixo de 900px a foto nem aparece.
          sizes="(max-width: 900px) 1px, 760px"
          className={s.photoImg}
        />
        <div className={s.photoVeil} />
      </div>

      <div className={s.plate}>
        <div className={s.plateBar}>
          <span className={s.plateDot} />
          <span className={s.plateTitle}>Painel da arena</span>
          <span className={s.plateLive}>hoje</span>
        </div>

        <div className={s.kpis}>
          <div className={s.kpi}>
            <div className={s.kpiV}>92%</div>
            <div className={s.kpiL}>Ocupação</div>
          </div>
          <div className={s.kpi}>
            <div className={s.kpiV}>R$ 14,2k</div>
            <div className={s.kpiL}>A receber</div>
          </div>
          <div className={s.kpi}>
            <div className={s.kpiV}>7</div>
            <div className={s.kpiL}>Na fila</div>
          </div>
        </div>

        <div className={s.rows}>
          <div className={s.row}>
            <span className={s.rowTime}>18:00</span>
            <span className={s.rowName}>Beach Tennis · Intermediário</span>
            <span className={s.rowFull}>8/8</span>
          </div>
          <div className={s.row}>
            <span className={s.rowTime}>19:00</span>
            <span className={s.rowName}>Funcional · Turma da noite</span>
            <span className={s.rowOpen}>6/8</span>
          </div>
          <div className={s.row}>
            <span className={s.rowTime}>20:00</span>
            <span className={s.rowName}>Beach Tennis · Avançado</span>
            <span className={s.rowFull}>8/8</span>
          </div>
        </div>

        <div className={s.plateFoot}>
          <span className={s.footLabel}>Top da semana</span>
          <span className={s.footChip}>Marina · 1.240</span>
          <span className={s.footChip}>Rafa · 1.180</span>
        </div>
      {/* O celular do aluno, atravessando a aresta inferior-esquerda DA PLACA.
          Filho da placa e não do palco: assim ele é posicionado em relação à
          placa e nunca invade a coluna de texto, qualquer que seja a largura. */}
          <div className={s.phone}>
          <div className={s.phoneScreen}>
            <div className={s.phHead}>
              <span className={s.phHi}>Olá, Marina</span>
              <span className={s.phDiv}>Ouro</span>
            </div>
            <div className={s.phPoints}>
              <span className={s.phPointsV}>1.240</span>
              <span className={s.phPointsL}>pontos na Liga</span>
            </div>
            <div className={s.phCard}>
              <div className={s.phCardT}>Beach Tennis · Intermediário</div>
              <div className={s.phCardS}>Hoje, 18:00 · Quadra 2</div>
              <span className={s.phTag}>confirmada</span>
            </div>
            <div className={s.phCard}>
              <div className={s.phCardT}>Open ArenaOrbi</div>
              <div className={s.phCardS}>Sáb, 12 jul · inscrições abertas</div>
            </div>
          </div>
        </div>
      </div>

      {/* Satélites: cruzam a aresta superior-direita da placa. */}
      <div className={`${s.sat} ${s.satA}`}>
        <div className={s.satTop}>Check-in Wellhub</div>
        <div className={s.satBody}>Marina entrou às 18:02</div>
      </div>
      <div className={`${s.sat} ${s.satB}`}>
        <div className={s.satTop}>PIX recebido</div>
        <div className={s.satBody}>R$ 69,90 · baixa automática</div>
      </div>

    </div>
  )
}
