# Blankfire · tiempos de cada palabra de la voz (faster-whisper en la GPU), para que los subtítulos vayan a la vez.
# Uso (con el Python de Voicebox): python words.py voz.wav salida.json es
import os, sys, json
try:
    import torch
    lib = os.path.join(os.path.dirname(torch.__file__), 'lib')
    os.add_dll_directory(lib); os.environ['PATH'] = lib + ';' + os.environ['PATH']
    cuda = torch.cuda.is_available()
except Exception:
    cuda = False
from faster_whisper import WhisperModel
wav, out, lang = sys.argv[1], sys.argv[2], (sys.argv[3] if len(sys.argv) > 3 else 'es')
m = WhisperModel('large-v3-turbo', device='cuda' if cuda else 'cpu', compute_type='float16' if cuda else 'int8')
segs, _ = m.transcribe(wav, language=lang, word_timestamps=True, beam_size=5, vad_filter=False)
words = [{'w': w.word.strip(), 's': round(w.start, 3), 'e': round(w.end, 3)} for s in segs for w in s.words if w.word.strip()]
json.dump(words, open(out, 'w', encoding='utf-8'), ensure_ascii=False)
print(len(words), 'palabras')
