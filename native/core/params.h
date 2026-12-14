// Flat parameter registry ('BAND.q', 'FOLD.amt' …): code, UI, host automation,
// macros and mutation rules all read and write through it (as params.js).
#pragma once
#include <functional>
#include <map>
#include <string>
#include <vector>

#include "dsp.h"

namespace dris {

struct ParamSpec {
  std::string key;
  float* v = nullptr;
  float min = 0, max = 1, def = 0, step = 0;
  bool log = false;
  std::function<void(float)> onSet;
};

class Params {
 public:
  void define(const std::string& key, float* v, float min, float max, float def, float step = 0, bool log = false, std::function<void(float)> onSet = {}) {
    ParamSpec p{upper(key), v, min, max, def, step, log, std::move(onSet)};
    *v = def;
    if (!map_.count(p.key)) order_.push_back(p.key);
    map_[p.key] = std::move(p);
    if (map_[upper(key)].onSet) map_[upper(key)].onSet(def);
  }
  bool has(const std::string& k) const { return map_.count(upper(k)) > 0; }
  const ParamSpec* spec(const std::string& k) const { auto it = map_.find(upper(k)); return it == map_.end() ? nullptr : &it->second; }
  float get(const std::string& k) const { auto* p = spec(k); return p ? *p->v : 0.f; }
  // returns false for an unknown key
  bool set(const std::string& k, double v) {
    auto it = map_.find(upper(k));
    if (it == map_.end() || !std::isfinite(v)) return false;
    auto& p = it->second;
    v = clampv(v, double(p.min), double(p.max));
    if (p.step > 0) v = std::round(v / p.step) * p.step;
    *p.v = float(v);
    if (p.onSet) p.onSet(float(v));
    return true;
  }
  float nudge(const std::string& k, float lo, float hi) {
    auto* p = spec(k); if (!p) return 0;
    double v;
    if (p->log && lo > 0) v = std::exp(std::log(std::max(1e-6f, *p->v)) + rnd().bi() * std::log(hi / lo) * 0.3);
    else v = *p->v + rnd().bi() * (hi - lo) * 0.3;
    set(k, clampv(v, double(lo), double(hi)));
    return *p->v;
  }
  void resetAll() { for (auto& k : order_) set(k, map_[k].def); }
  const std::vector<std::string>& keys() const { return order_; }
  static std::string upper(std::string s) { for (auto& c : s) c = char(toupper(c)); return s; }

 private:
  std::map<std::string, ParamSpec> map_;
  std::vector<std::string> order_;
};

}  // namespace dris
