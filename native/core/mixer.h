// The mixing desk: one channel strip per source (HIT SUB BAND GRAIN PAD) — level, pan,
// mute, solo and two post-fader sends — two returns (ROOM: a plate-like reverb,
// ECHO: a tempo-synced ping-pong delay) and a master fader.
//
// Signal flow per block:
//   source → [strip: level · pan · mute/solo] → patch graph (the inserts) → OUT ┐
//                    └─ sends A/B (post-fader) → ROOM / ECHO returns ─────────────┴→ master chain → master fader
#pragma once
#include <array>
#include <atomic>
#include <string>
#include <vector>

#include "dsp.h"
#include "fx.h"
#include "params.h"

namespace dris {

constexpr int kStrips = 5;  // HIT SUB BAND GRAIN PAD (same order as the graph's source nodes)
extern const char* const kStripNames[kStrips];

struct Mixer {
  struct Strip { float vol = 0, pan = 0, mute = 0, solo = 0, room = 0, echo = 0; Smooth gl, gr, sa, sb; };
  std::array<Strip, kStrips> ch;
  float roomRet = 0, echoRet = 0, master = 0;     // dB
  float roomSize = 2.8f, echoFb = 0.38f;
  double bpm = 138;

  // read-outs for meters (post-fader peaks, decaying in the UI)
  std::atomic<float> peak[kStrips + 3] = {};       // strips, ROOM, ECHO, MASTER

  void define(Params& P);
  void prepare(double sr, int maxBlock);
  // bufs: the five source buses (L/R), processed in place; fills the send buses
  void strips(float* const* L, float* const* R, int n);
  // adds the returns into the graph's OUT bus
  void returns(float* L, float* R, int n);
  // after the master chain
  void masterFader(float* L, float* R, int n);
  void reset();
  void snap();   // jump every fader to its value (before playback starts: no glide)

 private:
  static float db(float d) { return d <= -59.5f ? 0.f : std::pow(10.f, d / 20.f); }
  void retarget();
  double sr_ = 44100;
  std::vector<float> aL_, aR_, bL_, bR_, rL_, rR_;
  Reverb room_;
  Biquad roomHp_[2], echoHp_, echoLp_[2];
  Biquad cleanHp_[5][2];   // the mix by role: see kClean in mixer.cpp
  float cleanTrim_[5] = {1, 1, 1, 1, 1};
  DelayLine dL_, dR_;
  Smooth roomS_, echoS_, masterS_, timeS_;
};

}  // namespace dris
