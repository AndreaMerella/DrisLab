#include "script.h"

#include <cstring>

#include "generated/dris_js.h"
#include "json.h"
#include "quickjs.h"

namespace dris {

std::string jsQuote(const std::string& s) { Json j; j.type = Json::STR; j.s = s; return j.dump(); }

namespace {
Script* self(JSContext* ctx) { return static_cast<Script*>(JS_GetContextOpaque(ctx)); }
std::string arg(JSContext* ctx, int argc, JSValueConst* argv, int i) {
  if (i >= argc) return "";
  const char* s = JS_ToCString(ctx, argv[i]);
  std::string o = s ? s : "";
  JS_FreeCString(ctx, s);
  return o;
}
double num(JSContext* ctx, int argc, JSValueConst* argv, int i) {
  double d = 0;
  if (i < argc) JS_ToFloat64(ctx, &d, argv[i]);
  return d;
}
JSValue str(JSContext* ctx, const std::string& s) { return JS_NewStringLen(ctx, s.data(), s.size()); }

enum { H_CHECK, H_LOG, H_BPM, H_SET, H_DIG, H_REWIRE, H_CONNECT, H_DISCONNECT };
JSValue hostFn(JSContext* ctx, JSValueConst, int argc, JSValueConst* argv, int magic) {
  ScriptHost& h = self(ctx)->host;
  switch (magic) {
    case H_CHECK: {
      const std::string e = h.checkChord ? h.checkChord(arg(ctx, argc, argv, 0)) : "";
      if (!e.empty()) return JS_ThrowTypeError(ctx, "%s", e.c_str());
      return JS_UNDEFINED;
    }
    case H_LOG: if (h.log) h.log(arg(ctx, argc, argv, 0)); return JS_UNDEFINED;
    case H_BPM: if (h.setBpm) h.setBpm(num(ctx, argc, argv, 0)); return JS_UNDEFINED;
    case H_SET: if (h.set) h.set(arg(ctx, argc, argv, 0), num(ctx, argc, argv, 1)); return JS_UNDEFINED;
    case H_DIG: return str(ctx, h.dig ? h.dig(arg(ctx, argc, argv, 0)) : "");
    case H_REWIRE: return str(ctx, h.rewire ? h.rewire() : "");
    case H_CONNECT: case H_DISCONNECT:
      if (h.connect) h.connect(arg(ctx, argc, argv, 0), arg(ctx, argc, argv, 1), magic == H_CONNECT);
      return JS_UNDEFINED;
  }
  return JS_UNDEFINED;
}
}  // namespace

Script::Script(ScriptHost h) : host(std::move(h)) {
  rt_ = JS_NewRuntime();
  JS_SetMemoryLimit(rt_, 64 << 20);
  JS_SetMaxStackSize(rt_, 0);  // the audio thread is not the creating thread
  ctx_ = JS_NewContext(rt_);
  JS_SetContextOpaque(ctx_, this);
  JSValue g = JS_GetGlobalObject(ctx_), o = JS_NewObject(ctx_);
  const struct { const char* name; int len; int magic; } fns[] = {
      {"checkChord", 1, H_CHECK}, {"log", 1, H_LOG}, {"setBpm", 1, H_BPM}, {"set", 2, H_SET},
      {"dig", 1, H_DIG}, {"rewire", 0, H_REWIRE}, {"connect", 2, H_CONNECT}, {"disconnect", 2, H_DISCONNECT}};
  for (auto& f : fns) JS_SetPropertyStr(ctx_, o, f.name, JS_NewCFunctionMagic(ctx_, hostFn, f.name, f.len, JS_CFUNC_generic_magic, f.magic));
  JS_SetPropertyStr(ctx_, g, "__host", o);
  JS_FreeValue(ctx_, g);
  JSValue r = JS_Eval(ctx_, reinterpret_cast<const char*>(kDrisJs), kDrisJsLen, "dris.js", JS_EVAL_TYPE_GLOBAL);
  if (JS_IsException(r)) { JSValue e = JS_GetException(ctx_); const char* m = JS_ToCString(ctx_, e); fprintf(stderr, "[dris] bundle failed: %s\n", m ? m : "?"); JS_FreeCString(ctx_, m); JS_FreeValue(ctx_, e); }
  JS_FreeValue(ctx_, r);
}

Script::~Script() {
  if (ctx_) JS_FreeContext(ctx_);
  if (rt_) JS_FreeRuntime(rt_);
}

std::string Script::call(const char* fn, const char* args) {
  std::string src = std::string("DRIS.") + fn + "(" + args + ")";
  JSValue r = JS_Eval(ctx_, src.c_str(), src.size(), "<call>", JS_EVAL_TYPE_GLOBAL);
  std::string out;
  if (JS_IsException(r)) {
    JSValue e = JS_GetException(ctx_);
    const char* m = JS_ToCString(ctx_, e);
    out = std::string("✗ ") + (m ? m : "error");
    JS_FreeCString(ctx_, m); JS_FreeValue(ctx_, e);
  } else if (JS_IsString(r)) {
    const char* m = JS_ToCString(ctx_, r);
    out = m ? m : "";
    JS_FreeCString(ctx_, m);
  }
  JS_FreeValue(ctx_, r);
  JS_RunGC(rt_);
  return out;
}

std::string Script::load(const std::string& code, int bar, double bpm, bool now, bool fresh) {
  const std::string a = jsQuote(code) + "," + std::to_string(bar) + "," + std::to_string(bpm) + "," + (now ? "true" : "false") + "," + (fresh ? "true" : "false");
  return call("load", a.c_str());
}
std::string Script::check(const std::string& code, int bar, double bpm) {
  const std::string a = jsQuote(code) + "," + std::to_string(bar) + "," + std::to_string(bpm);
  return call("check", a.c_str());
}
std::string Script::cycle(int bar, double bpm, double density, const std::string& rot) {
  const std::string a = std::to_string(bar) + "," + std::to_string(bpm) + "," + std::to_string(density) + "," + jsQuote(rot);
  return call("cycle", a.c_str());
}
std::string Script::rule(int id, int bar) { const std::string a = std::to_string(id) + "," + std::to_string(bar); return call("rule", a.c_str()); }
std::string Script::presets() { return call("presets", ""); }
std::string Script::genres() { return call("genres", ""); }
std::string Script::random(const std::string& g) { return call("random", jsQuote(g).c_str()); }
void Script::stop() { call("stop", ""); }

}  // namespace dris
