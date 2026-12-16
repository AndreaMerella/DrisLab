set(DRIS_FORMATS VST3 Standalone)
if(APPLE)
  list(APPEND DRIS_FORMATS AU)
endif()

juce_add_plugin(DrisLab
  COMPANY_NAME "NOKT"
  BUNDLE_ID "lab.dris.drislab"
  PLUGIN_MANUFACTURER_CODE Dris
  PLUGIN_CODE Drs1
  FORMATS ${DRIS_FORMATS}
  PRODUCT_NAME "NOKT"
  IS_SYNTH TRUE
  NEEDS_MIDI_INPUT TRUE
  NEEDS_MIDI_OUTPUT FALSE
  IS_MIDI_EFFECT FALSE
  EDITOR_WANTS_KEYBOARD_FOCUS TRUE
  COPY_PLUGIN_AFTER_BUILD FALSE
  VST3_CATEGORIES Instrument Synth
  AU_MAIN_TYPE kAudioUnitType_MusicDevice
  ICON_BIG ${CMAKE_CURRENT_SOURCE_DIR}/assets/icon.png)

juce_add_binary_data(DrisAssets SOURCES assets/JetBrainsMono-Regular.ttf assets/JetBrainsMono-Bold.ttf assets/Barlow-Medium.ttf assets/Barlow-SemiBold.ttf assets/icon.png assets/logo.png)

target_sources(DrisLab PRIVATE PluginProcessor.cpp PluginEditor.cpp MixerPanel.cpp)
target_compile_definitions(DrisLab PUBLIC
  JUCE_WEB_BROWSER=0 JUCE_USE_CURL=0 JUCE_VST3_CAN_REPLACE_VST2=0
  JUCE_DISPLAY_SPLASH_SCREEN=0)
target_link_libraries(DrisLab
  PRIVATE dris_core DrisAssets juce::juce_audio_utils juce::juce_gui_extra
  PUBLIC juce::juce_recommended_config_flags juce::juce_recommended_lto_flags juce::juce_recommended_warning_flags)

# a tiny host that loads the built VST3 and plays it against a fake DAW playhead (used by CI)
juce_add_console_app(plugin-host-test PRODUCT_NAME "plugin-host-test")
target_sources(plugin-host-test PRIVATE ../tools/plugin-host-test.cpp)
target_compile_definitions(plugin-host-test PRIVATE JUCE_PLUGINHOST_VST3=1 JUCE_WEB_BROWSER=0 JUCE_USE_CURL=0 JUCE_MODAL_LOOPS_PERMITTED=1)
target_link_libraries(plugin-host-test PRIVATE juce::juce_audio_processors juce::juce_audio_formats juce::juce_gui_basics
  PUBLIC juce::juce_recommended_config_flags)
