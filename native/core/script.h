// The code language, run by an embedded QuickJS: the browser's own lang.js and
// presets.js (bundled into generated/dris_js.h), so programs, presets and the
// randomizer behave exactly as on the web.
//
// One Script per thread: the audio thread owns the one that runs cycles, the UI
// thread owns another for validation, presets and RANDOM.
#pragma once
#include <functional>
#include <string>

struct JSRuntime;
struct JSContext;

namespace dris {

struct ScriptHost {  // natives the JS calls back into
  std::function<std::string(const std::string&)> checkChord;  // "" or error
  std::function<void(const std::string&)> log;
  std::function<void(double)> setBpm;
  std::function<void(const std::string&, double)> set;
  std::function<std::string(const std::string&)> dig;
  std::function<std::string()> rewire;
  std::function<void(const std::string&, const std::string&, bool)> connect;  // bool: connect / disconnect
};

class Script {
 public:
  explicit Script(ScriptHost host);
  ~Script();
  Script(const Script&) = delete;
  Script& operator=(const Script&) = delete;

  // compile + dry run; "" on success. now = replace at once (transport stopped)
  std::string load(const std::string& code, int bar, double bpm, bool now, bool fresh = true);
  std::string check(const std::string& code, int bar, double bpm);
  std::string cycle(int bar, double bpm, double density, const std::string& rotJson);  // JSON
  std::string rule(int fnId, int bar);
  std::string presets();
  std::string genres();
  std::string random(const std::string& genre);
  void stop();
  ScriptHost host;

 private:
  std::string call(const char* fn, const char* argsJs);
  JSRuntime* rt_ = nullptr;
  JSContext* ctx_ = nullptr;
};

std::string jsQuote(const std::string& s);  // JSON-quote a string for use as a JS literal

}  // namespace dris
