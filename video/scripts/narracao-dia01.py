# Requisitos: pip install kokoro-onnx soundfile; model.onnx e voices.npz (Kokoro-82M-v1.0-ONNX, Hugging Face).
# pm_alex = Ari, pf_dora = Bia e Dona Cida (tom -8%), pm_santa = alunos e Caos (tom +40%).
# Narração de IA dos 3 vídeos do Dia 01: só falas (sem indicação de cena), ritmo mais
# ligeiro e pausas internas encurtadas. Saída: video/public/audio/d01v1|v2|v3.
import soundfile as sf, numpy as np, subprocess, os, json
from kokoro_onnx import Kokoro
k = Kokoro('model.onnx', 'voices.npz')
OUT = '/home/user/beach-tennis-app/video/public/audio/'
SPEED = 1.12
FILTRO = 'silenceremove=start_periods=1:start_threshold=-45dB:stop_periods=-1:stop_duration=0.18:stop_silence=0.07:stop_threshold=-45dB'
V = {
 'd01v1': [
  ('v1_01','pm_alex','Tem vaga às dezoito horas?',1.0),
  ('v1_02','pm_alex','O aluno vê sozinho, no celular.',1.0),
  ('v1_03','pf_dora','Antes eu perguntava no grupo.',1.0),
  ('v1_04','pm_alex','A faixa da semana e o calendário do mês mostram tudo.',1.0),
  ('v1_05','pm_alex','Tocou na aula: quantas vagas sobram e quem já vai.',1.0),
  ('v1_06','pm_alex','Tem vaga? Entra. Lotou? O botão vira fila de espera.',1.0),
  ('v1_07','pf_dora','Tô dentro!',1.0),
  ('v1_08','pm_alex','Salva e marca o dono da sua arena.',1.0),
 ],
 'd01v2': [
  ('v2_01','pm_alex','O som de uma arena sem sistema.',1.0),
  ('v2_02','pm_alex','Essa é a Dona Cida, da Arena Maré Alta. Domingo à noite, reescrevendo a semana.',1.0),
  ('v2_03','pm_santa','Tem aula segunda?',1.0),
  ('v2_04','pf_dora','Peraí que tá anotado no caderninho.',0.92),
  ('v2_06','pm_alex','Ela cadastra cada turma uma vez só: dia, horário, espaço e vagas.',1.0),
  ('v2_07','pm_alex','Um toque em Gerar semana monta a semana. Ou liga o automático e escolhe o dia.',1.0),
  ('v2_08','pm_alex','Os fixos já entram nas aulas, e o aluno recebe o aviso no app.',1.0),
  ('v2_09','pm_alex','Não é desorganização sua. É falta de ferramenta. Link da bio: primeiro mês grátis, sem cartão.',1.0),
 ],
 'd01v3': [
  ('v3_01','pm_santa','Bom diaaa, grupo!',1.4),
  ('v3_02','pm_alex','São cinco e quarenta e sete de uma segunda-feira.',1.0),
  ('v3_03','pf_dora','Gente, sábado tem aulão de futevôlei!',0.92),
  ('v3_04','pm_alex','Sábado: dois alunos e um cachorro.',1.0),
  ('v3_05','pm_santa','Que aulão? Ninguém avisou!',1.0),
  ('v3_06','pm_alex','Calma, Dona Cida.',1.0),
  ('v3_07','pm_alex','No painel, em Notificações: escreve uma vez, escolhe quem recebe e os canais.',1.0),
  ('v3_08','pm_alex','O recado fica no sininho de cada aluno e chega no celular de quem ativou.',1.0),
  ('v3_09','pm_alex','Marca a dona da sua arena. Com carinho.',1.0),
 ],
}
dur = {}
for pasta, itens in V.items():
    for f in os.listdir(OUT+pasta):
        if f.startswith('v') and f.endswith('.wav'): os.remove(OUT+pasta+'/'+f)
    for nome, voz, texto, pitch in itens:
        x, sr = k.create(texto, voice=voz, speed=SPEED, lang='pt-br')
        p = OUT+pasta+'/'+nome+'.wav'; sf.write(p, x, sr)
        af = FILTRO if pitch == 1.0 else f'asetrate={int(sr*pitch)},aresample={sr},atempo={1/pitch:.4f},'+FILTRO
        tmp = p+'.t.wav'
        subprocess.run(['ffmpeg','-y','-loglevel','error','-i',p,'-af',af,tmp],check=True); os.replace(tmp,p)
        y, s2 = sf.read(p); dur[nome] = round(len(y)/s2, 2)
        print(nome, voz, dur[nome], texto)
json.dump(dur, open('dur.json','w'))
