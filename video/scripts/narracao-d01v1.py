# Gera a narração de IA (Kokoro, voz em português) do D01-V1 em arquivos .wav.
# Precisa: pip install kokoro-onnx soundfile; model.onnx e voices.npz do repositório
# onnx-community/Kokoro-82M-v1.0-ONNX (Hugging Face; voices.npz montado dos .bin pf_dora, pm_alex e pm_santa).
# pm_alex = Ari, pf_dora = Bia. Saída vai para video/public/audio/d01v1/.
import soundfile as sf, numpy as np, sys, json
from kokoro_onnx import Kokoro
k = Kokoro('model.onnx', 'voices.npz')
lines = [
 ('v1_01','pm_alex','Tem vaga às dezoito horas?'),
 ('v1_02','pm_alex','O aluno vê sozinho, no celular. Abre a cortina!'),
 ('v1_03','pf_dora','Antes eu perguntava no grupo.'),
 ('v1_04','pm_alex','A faixa da semana e o calendário do mês mostram tudo.'),
 ('v1_05','pm_alex','Tocou na aula: quantas vagas sobram e quem já vai.'),
 ('v1_06','pm_alex','Tem vaga? Entra. Lotou? O botão vira fila de espera.'),
 ('v1_07','pf_dora','Tô dentro!'),
 ('v1_08','pm_alex','Salva e marca o dono da sua arena.'),
]
for name,voice,text in lines:
    samples, sr = k.create(text, voice=voice, speed=1.0, lang='pt-br')
    sf.write(name+'.wav', samples, sr)
    print(name, voice, round(len(samples)/sr,2),'s', text)
