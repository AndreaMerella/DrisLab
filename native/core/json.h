// Minimal JSON value + parser (enough for cycle events, presets and .dris files).
#pragma once
#include <map>
#include <memory>
#include <string>
#include <vector>

namespace dris {

struct Json {
  enum Type { NUL, BOOL, NUM, STR, ARR, OBJ } type = NUL;
  bool b = false; double n = 0; std::string s;
  std::vector<Json> a;
  std::vector<std::pair<std::string, Json>> o;

  const Json* get(const std::string& k) const { for (auto& kv : o) if (kv.first == k) return &kv.second; return nullptr; }
  double num(const std::string& k, double def) const { auto* v = get(k); return v && v->type == NUM ? v->n : v && v->type == BOOL ? (v->b ? 1 : 0) : def; }
  std::string str(const std::string& k, const std::string& def = "") const { auto* v = get(k); return v && v->type == STR ? v->s : def; }
  bool truthy(const std::string& k) const { auto* v = get(k); return v && ((v->type == BOOL && v->b) || (v->type == NUM && v->n != 0) || (v->type == STR && !v->s.empty())); }
  bool has(const std::string& k) const { auto* v = get(k); return v && v->type != NUL; }

  static Json parse(const std::string& text, std::string* err = nullptr);
  std::string dump() const;
};

}  // namespace dris
