# DRIS LAB — native

The same instrument as the web app, as a **VST3 / AU plugin**, a **standalone app**
and a **command-line renderer**. Nothing to install for the browser version — this is the
optional "install it and go further" edition: lower latency, host tempo sync, automation,
MIDI, renders straight into your DAW, no browser limits.

Install steps for users: [`INSTALL.txt`](INSTALL.txt). Download builds from the
**Actions → native** workflow (one zip per platform).

## How it's built

```
native/
  core/            dris-core — the sound engine, plain C++17, no plugin framework
    sources.*        the 12 generated sources + sample tools + analysis (onsets, spectral peaks)
    voices.*         HIT SUB BAND GRAIN (carved from the source) and the PAD chord engine
    fx.*             FOLD CRUSH STUT CHOP FILT DLY VERB, clean master (de-harsh, glue, limiter)
    engine.*         transport/sequencer, patch graph, mutation rules, macros, presets, state
    script.*         the code language: QuickJS running the web app's own lang.js + presets.js
    generated/       dris_js.h — those JS files, bundled (re-generate: node native/scripts/bundle-js.mjs)
  plugin/          JUCE 8 wrapper: VST3 + AU + Standalone, editor, host sync, automation, MIDI
  tools/           dris-render (offline renderer) · plugin-host-test (loads the VST3 like a DAW)
```

**One language, two engines.** The browser and the plugin run the *same* `src/lang.js` and
`src/presets.js` — natively inside an embedded QuickJS. Edit a preset or a verb once on the
web side, run `node native/scripts/bundle-js.mjs`, and the plugin has it too (CI fails if you
forget). The sound engine is a line-by-line C++ port of the Web Audio graph; the generated
sources use the same seeded random generator, so `source('rain', 4)` is the same rain in both.

## Build it yourself

Needs CMake ≥ 3.22 and a C++17 compiler (Xcode, Visual Studio 2022, or gcc/clang).
JUCE 8 and QuickJS are downloaded automatically.

```bash
cmake -S native -B build -DCMAKE_BUILD_TYPE=Release
```
```bash
cmake --build build --config Release --parallel --target DrisLab_VST3 DrisLab_Standalone dris-render
```

Linux also needs: `libasound2-dev libfreetype-dev libfontconfig1-dev libx11-dev libxrandr-dev
libxinerama-dev libxcursor-dev libxcomposite-dev libxext-dev libgl1-mesa-dev`.

## dris-render

```bash
dris-render --list
dris-render --preset "RAIN ON GLASS" --bars 16 -o rain.wav
dris-render --random BREAKCORE --bars 8 --macro CHAOS=0.8
dris-render --patch saved.dris --sample field-recording.wav --bars 32
dris-render --all --bars 4 --stats        # every preset: peak, rms, hiss above 8 kHz, clipping, speed
```

A `.dris` file saved from the web app loads in `dris-render` and the plugin, and vice versa
(the plugin stores the same JSON as its state).

## Status

Done: every web preset (SPECTRAL ARCHAEOLOGY), RANDOM in all five styles, code + live swap on
the next bar, chords, all effects, mutation rules, macros, BREAK, renders, own samples,
host sync, MIDI, state. The standalone app: scenes A–D + CHAIN, ● REC to WAV, BPM drag + TAP,
SIMPLE/FULL views, OPEN/SAVE `.dris`, audio settings, scope, welcome/help card, keyboard
shortcuts, session restored on launch. Measured against the browser: same loudness range, no clipping,
no hiss above 8 kHz.

Not yet: the BYTES and NOISE instruments (2 of the 16 web presets),
VNGRD clock sync (`BroadcastChannel` is browser-only — a local OSC/Link bridge is the native
equivalent), notarised/signed installers, a WebView UI that reuses the web interface.

Licensing note: JUCE 8 is dual-licensed (AGPLv3 or commercial). Open-source builds are fine
under AGPL; selling closed-source binaries needs a JUCE licence. The VST3 SDK is bundled by JUCE.
