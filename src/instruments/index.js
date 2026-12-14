// Instrument registry. Add a weird instrument = add one file + one line here.
//
// Plugin contract
// ───────────────
// export default { id, name, create(host) }
//   host = { engine, params, log(msg, cls?), flash(voice, time) }
//
// create() returns an instance with:
//   voices   : ['HIT', …]                 pattern targets + patch-graph source nodes
//   outputs  : { HIT: AudioNode, … }      one output per voice
//   cables   : [['HIT', 'CRUSH'], …]      default patch (fx ids: FOLD STUT CRUSH DLY OUT, plus KIT)
//   code     : string                     default program for the editor
//   trigger(voice, time, opts)            opts: { vel, pitch, steps, dur, …seq opts }
//   dig(voice?) → string                  instrument-specific mutation ('dig' rule)
//   mount(el) / unmount() / dispose()     UI lives only inside the source strip
//   draw?(css)                            optional rAF hook
//   getState() / async setState(state)    persisted in .DRIS
// Params are defined on host.params as 'VOICE.key' and are reachable from code via set().
import archaeology from './archaeology.js';
import noise from './noise.js';
import bytes from './bytes.js';

export const INSTRUMENTS = [archaeology, noise, bytes];
export const byId = (id) => INSTRUMENTS.find((i) => i.id === id) || INSTRUMENTS[0];
