# radio-bank — the spoken lines behind RADIO, `radio()` and INTERCEPT

22 short fictional radio lines, 8 kHz µ-law mono (`radio-bank.ulaw`; offsets, lengths
and text in `radio-bank.json`). They were synthesized offline with the Piper TTS engine
(https://github.com/rhasspy/piper). Rebuild with `native/scripts/radio-bank.md`.

Voices used:
- **LibriTTS "high" Piper voice**, speakers 400, 60, 20, 7, 12. Trained on LibriTTS
  (Zen et al., 2019, http://www.openslr.org/60/), licensed **CC BY 4.0**.
- **Kathleen** Piper voice (the numbers station), trained on
  https://github.com/rhasspy/dataset-voice-kathleen, licensed **CC0**.

The script (the words) is original to NOKT.

## Live voices (`say()`, `radio('your words')`, browser)

Downloaded on first use, not stored in this repository:
- Voice: **LibriTTS-R medium** from https://huggingface.co/rhasspy/piper-voices — trained on
  LibriTTS-R (Koizumi et al., 2023), **CC BY 4.0**.
- Engine: Piper (https://github.com/rhasspy/piper) via onnxruntime-web (MIT) and
  @diffusionstudio/piper-wasm (piper-phonemize + espeak-ng data) from jsDelivr.

## Brand

- NOKT wordmark: outlines of **Unbounded** SemiBold by NaN (SIL Open Font License 1.1).
- UI fonts: Barlow, IBM Plex, JetBrains Mono (SIL Open Font License 1.1), self-hosted in `fonts/`.
