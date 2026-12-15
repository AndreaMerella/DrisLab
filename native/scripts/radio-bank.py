import json, subprocess, os
L = json.load(open('radio-lines.json'))
LT = 'voices/voice-en-us-libritts-high/en-us-libritts-high.onnx'
KA = 'voices/voice-en-us-kathleen-low/en-us-kathleen-low.onnx'
V = {'A': (LT, ['-s', '400']), 'B': (LT, ['-s', '60']), 'C': (LT, ['-s', '20']), 'D': (LT, ['-s', '7']), 'T': (LT, ['-s', '12']), 'N': (KA, ['--length-scale', '1.35'])}
idx, blob = [], bytearray()
for i, (tag, who, text) in enumerate(L):
    m, extra = V[who]
    w = f'bank/l{i:02d}.wav'
    subprocess.run(['tts/bin/piper', '-m', m, *extra, '-f', w], input=text.encode(), check=True, capture_output=True)
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', w, '-af',
        'silenceremove=start_periods=1:start_threshold=-45dB:stop_periods=-1:stop_threshold=-45dB:stop_duration=0.25,loudnorm=I=-16:TP=-1.5:LRA=7,aresample=8000',
        '-ac', '1', '-ar', '8000', '-f', 'mulaw', '-'], check=True, capture_output=True).stdout
    idx.append({'tag': tag, 'who': who, 'text': text, 'off': len(blob), 'len': len(raw)})
    blob += raw
open('radio-bank.ulaw', 'wb').write(blob)
json.dump(idx, open('radio-bank.json', 'w'), indent=0)
print(len(blob), 'bytes', round(len(blob) / 8000, 1), 's')
for e in idx: print(e['tag'], e['who'], round(e['len'] / 8000, 2), e['text'])
