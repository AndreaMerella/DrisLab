#include "json.h"

#include <cstdio>
#include <cstdlib>
#include <stdexcept>

namespace dris {

namespace {
struct P {
  const std::string& t; size_t i = 0;
  void ws() { while (i < t.size() && (t[i] == ' ' || t[i] == '\n' || t[i] == '\r' || t[i] == '\t')) i++; }
  [[noreturn]] void fail(const char* m) { throw std::runtime_error(std::string("json: ") + m + " at " + std::to_string(i)); }
  static void utf8(std::string& o, unsigned c) {
    if (c < 0x80) o += char(c);
    else if (c < 0x800) { o += char(0xC0 | (c >> 6)); o += char(0x80 | (c & 63)); }
    else if (c < 0x10000) { o += char(0xE0 | (c >> 12)); o += char(0x80 | ((c >> 6) & 63)); o += char(0x80 | (c & 63)); }
    else { o += char(0xF0 | (c >> 18)); o += char(0x80 | ((c >> 12) & 63)); o += char(0x80 | ((c >> 6) & 63)); o += char(0x80 | (c & 63)); }
  }
  std::string str() {
    std::string o; i++;
    while (i < t.size() && t[i] != '"') {
      char c = t[i++];
      if (c != '\\') { o += c; continue; }
      if (i >= t.size()) fail("bad escape");
      c = t[i++];
      switch (c) {
        case 'n': o += '\n'; break; case 't': o += '\t'; break; case 'r': o += '\r'; break;
        case 'b': o += '\b'; break; case 'f': o += '\f'; break;
        case 'u': {
          unsigned u = unsigned(strtoul(t.substr(i, 4).c_str(), nullptr, 16)); i += 4;
          if (u >= 0xD800 && u < 0xDC00 && t.compare(i, 2, "\\u") == 0) {
            unsigned lo = unsigned(strtoul(t.substr(i + 2, 4).c_str(), nullptr, 16)); i += 6;
            u = 0x10000 + ((u - 0xD800) << 10) + (lo - 0xDC00);
          }
          utf8(o, u); break;
        }
        default: o += c;
      }
    }
    i++;
    return o;
  }
  Json val() {
    ws(); Json j;
    if (i >= t.size()) fail("eof");
    const char c = t[i];
    if (c == '{') {
      j.type = Json::OBJ; i++; ws();
      if (t[i] == '}') { i++; return j; }
      for (;;) { ws(); if (t[i] != '"') fail("key"); std::string k = str(); ws(); if (t[i++] != ':') fail(":"); j.o.emplace_back(k, val()); ws(); if (t[i] == ',') { i++; continue; } if (t[i++] != '}') fail("}"); break; }
    } else if (c == '[') {
      j.type = Json::ARR; i++; ws();
      if (t[i] == ']') { i++; return j; }
      for (;;) { j.a.push_back(val()); ws(); if (t[i] == ',') { i++; continue; } if (t[i++] != ']') fail("]"); break; }
    } else if (c == '"') { j.type = Json::STR; j.s = str(); }
    else if (t.compare(i, 4, "true") == 0) { j.type = Json::BOOL; j.b = true; i += 4; }
    else if (t.compare(i, 5, "false") == 0) { j.type = Json::BOOL; i += 5; }
    else if (t.compare(i, 4, "null") == 0) { i += 4; }
    else { char* e; j.type = Json::NUM; j.n = strtod(t.c_str() + i, &e); if (e == t.c_str() + i) fail("value"); i = size_t(e - t.c_str()); }
    return j;
  }
};
void esc(std::string& o, const std::string& s) {
  o += '"';
  for (unsigned char c : s) {
    if (c == '"') o += "\\\""; else if (c == '\\') o += "\\\\"; else if (c == '\n') o += "\\n";
    else if (c == '\r') o += "\\r"; else if (c == '\t') o += "\\t";
    else if (c < 0x20) { char b[8]; snprintf(b, sizeof b, "\\u%04x", c); o += b; } else o += char(c);
  }
  o += '"';
}
void dumpTo(const Json& j, std::string& o) {
  switch (j.type) {
    case Json::NUL: o += "null"; break;
    case Json::BOOL: o += j.b ? "true" : "false"; break;
    case Json::NUM: { char b[32]; snprintf(b, sizeof b, "%.10g", j.n); o += b; break; }
    case Json::STR: esc(o, j.s); break;
    case Json::ARR: o += '['; for (size_t k = 0; k < j.a.size(); k++) { if (k) o += ','; dumpTo(j.a[k], o); } o += ']'; break;
    case Json::OBJ: o += '{'; for (size_t k = 0; k < j.o.size(); k++) { if (k) o += ','; esc(o, j.o[k].first); o += ':'; dumpTo(j.o[k].second, o); } o += '}'; break;
  }
}
}  // namespace

Json Json::parse(const std::string& text, std::string* err) {
  try { P p{text}; return p.val(); }
  catch (const std::exception& e) { if (err) *err = e.what(); return Json(); }
}
std::string Json::dump() const { std::string o; dumpTo(*this, o); return o; }

}  // namespace dris
