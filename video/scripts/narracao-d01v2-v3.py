# Gera a narração de IA (Kokoro) dos vídeos 2 e 3 do Dia 01 e o efeito "plim" do vídeo 2.
# Mesmos requisitos de narracao-d01v1.py. Caos usa pm_santa com tom +40%; Dona Cida usa pf_dora com tom -8%.
import soundfile as sf, numpy as np, subprocess, os
from kokoro_onnx import Kokoro
k = Kokoro('model.onnx', 'voices.npz')
OUT='/home/user/beach-tennis-app/video/public/audio/'
def go(folder, items):
    for name,voice,text,speed,pitch in items:
        x, sr = k.create(text, voice=voice, speed=speed, lang='pt-br')
        p = OUT+folder+'/'+name+'.wav'
        sf.write(p, x, sr)
        if pitch != 1.0:  # sobe/desce o tom sem mudar a duração
            tmp = p+'.tmp.wav'
            subprocess.run(['ffmpeg','-y','-loglevel','error','-i',p,'-af',f'asetrate={int(sr*pitch)},aresample={sr},atempo={1/pitch:.4f}',tmp],check=True)
            os.replace(tmp,p)
            x,sr = sf.read(p)
        print(folder,name,voice,round(len(x)/sr,2),'s',text)
go('d01v2',[
 ('v2_01','pm_alex','O som de uma arena sem sistema.',1.0,1.0),
 ('v2_02','pm_alex','Essa é a Dona Cida, da Arena Maré Alta. Domingo à noite, reescrevendo a semana.',1.0,1.0),
 ('v2_03','pm_santa','Tem aula segunda?',1.0,1.0),
 ('v2_04','pf_dora','Peraí que tá anotado no caderninho.',0.95,0.92),
 ('v2_05','pm_alex','Segundo ato!',1.0,1.0),
 ('v2_06','pm_alex','Ela cadastra cada turma uma vez só: dia, horário, espaço e vagas.',1.0,1.0),
 ('v2_07','pm_alex','Um toque em Gerar semana monta a semana. Ou liga o automático e escolhe o dia.',1.0,1.0),
 ('v2_08','pm_alex','Os fixos já entram nas aulas, e o aluno recebe o aviso no app.',1.0,1.0),
 ('v2_09','pm_alex','Não é desorganização sua. É falta de ferramenta. Link da bio: primeiro mês grátis, sem cartão.',1.0,1.0),
])
go('d01v3',[
 ('v3_01','pm_santa','Bom diaaa, grupo!',1.1,1.4),
 ('v3_02','pm_alex','São cinco e quarenta e sete de uma segunda-feira.',1.0,1.0),
 ('v3_03','pf_dora','Gente, sábado tem aulão de futevôlei!',0.95,0.92),
 ('v3_04','pm_alex','Sábado: dois alunos e um cachorro.',1.0,1.0),
 ('v3_05','pm_santa','Que aulão? Ninguém avisou!',1.0,1.0),
 ('v3_06','pm_alex','Calma, Dona Cida.',1.0,1.0),
 ('v3_07','pm_alex','No painel, em Notificações: escreve uma vez, escolhe quem recebe e os canais.',1.0,1.0),
 ('v3_08','pm_alex','O recado fica no sininho de cada aluno e chega no celular de quem ativou.',1.0,1.0),
 ('v3_09','pm_alex','Marca a dona da sua arena. Com carinho.',1.0,1.0),
])
# efeito do "plim" do v2: cascata de bipes cada vez mais rápida (0 a 3 s)
sr=24000; n=int(sr*3); y=np.zeros(n); t=0.0; gap=0.45; i=0
while t<2.8:
    f=[1318,1568,1760,1046][i%4]; d=int(sr*0.12); tt=np.arange(d)/sr
    y[int(t*sr):int(t*sr)+d]+=0.35*np.sin(2*np.pi*f*tt)*np.exp(-tt*28)
    t+=gap; gap=max(0.07,gap*0.82); i+=1
sf.write(OUT+'d01v2/plim.wav', y.astype(np.float32), sr)
