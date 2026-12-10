// app/inicio/page.tsx
// Entrada do app: manda cada um para a sua casa.
//
// É o `start_url` do manifest. Antes ele apontava direto para /home, então
// relançar o PWA sempre abria a área do ALUNO — inclusive para o dono da
// academia, que ficava com a impressão de ter "virado aluno" a cada
// atualização. O login já decidia isso pelo papel
// (app/(auth)/login/page.tsx: isAdmin ? '/admin/dashboard' : '/home'); esta
// rota é a mesma decisão, agora também para quem abre o app pelo ícone.
//
// Não renderiza nada — só redireciona. force-dynamic porque a decisão depende
// da sessão e da academia ativa (cookie), que não existem em tempo de build.
//
// A decisão fica dentro de um <Suspense> DE PROPÓSITO. Esta rota é a primeira coisa que o
// celular carrega ao abrir o app instalado, e até o primeiro desenho quem aparece é a tela
// de abertura do sistema (o ícone sobre o azul), que o app não consegue remover. Com o
// redirect() direto na página, o servidor só respondia depois do Auth e da consulta de
// vínculos, e ainda mandava para /home, que repete o trabalho antes de enviar o HTML:
// medido com 250 ms por chamada ao Supabase, a abertura animada só aparecia aos ~1,7 s. Com
// o Suspense o servidor envia na hora a casca do layout raiz (que traz a abertura) e o
// destino sai depois, por <Redirecionar>, uma navegação do CLIENTE: o documento é o MESMO,
// então a animação não reinicia e o app carrega por baixo dela. (O redirect() do servidor,
// depois da casca enviada, viraria um meta refresh de 1 s que recarrega a página e corta
// a animação no meio: foi o primeiro desenho desta rota, e o teste pegou.)
import { Suspense } from 'react'
import { Redirecionar } from './Redirecionar'
import { getAuthUser, getMemberships, getActiveOrgId } from '@/lib/supabase/server'
import { isStaffOfActiveOrg } from '@/lib/org/activeOrg'

export const dynamic = 'force-dynamic'

async function Destino() {
  const user = await getAuthUser()
  if (!user) return <Redirecionar para="/login" />

  const [memberships, activeOrgId] = await Promise.all([getMemberships(), getActiveOrgId()])

  // Aluno com 2+ academias e sem academia ativa resolvida cai em /home, que tem
  // o desvio para /selecionar-academia — não duplicamos essa regra aqui.
  return <Redirecionar para={isStaffOfActiveOrg(memberships, activeOrgId) ? '/admin/dashboard' : '/home'} />
}

export default function InicioPage() {
  return (
    <Suspense fallback={null}>
      <Destino />
    </Suspense>
  )
}
