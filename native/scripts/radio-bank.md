# Rebuilding audio/radio-bank.*

Offline, once; the result is committed.

    python3 -m venv tts && tts/bin/pip install piper-tts
    # voices from https://github.com/rhasspy/piper/releases/tag/v0.0.2 :
    #   voice-en-us-libritts-high.tar.gz (CC BY 4.0), voice-en-us-kathleen-low.tar.gz (CC0)
    #   unpack into voices/voice-<name>/
    python3 radio-bank.py            # reads radio-lines.json, needs ffmpeg
    cp radio-bank.ulaw radio-bank.json ../../audio/
    node gen-radio-header.mjs        # → native/core/generated/radio_bank.h

Lines are [scene, speaker, text]. Speakers: A Nightjar (LibriTTS 400), B Control (60),
C unknown station (20), D Kestrel four (7), T tower (12), N numbers (Kathleen, slowed).
