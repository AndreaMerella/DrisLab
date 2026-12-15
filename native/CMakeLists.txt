cmake_minimum_required(VERSION 3.22)
project(DrisLab VERSION 0.1.0 LANGUAGES C CXX)

# ─── options ───
option(DRIS_BUILD_PLUGIN "Build the JUCE plugin (VST3 / AU / Standalone)" ON)
option(DRIS_BUILD_TOOLS "Build the dris-render command-line renderer" ON)
set(DRIS_JUCE_DIR "" CACHE PATH "Use a local JUCE checkout instead of downloading JUCE 8")
set(DRIS_QUICKJS_DIR "" CACHE PATH "Use a local quickjs-ng checkout instead of downloading it")

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_POSITION_INDEPENDENT_CODE ON)
if(APPLE)
  set(CMAKE_OSX_DEPLOYMENT_TARGET "11.0" CACHE STRING "")
endif()
if(MSVC)
  set(CMAKE_MSVC_RUNTIME_LIBRARY "MultiThreaded$<$<CONFIG:Debug>:Debug>")
  add_compile_options(/utf-8)
endif()

include(FetchContent)

# ─── QuickJS (quickjs-ng: runs the web app's lang.js + presets.js) ───
if(DRIS_QUICKJS_DIR)
  set(quickjs_SOURCE_DIR ${DRIS_QUICKJS_DIR})
else()
  # SOURCE_SUBDIR points nowhere: we only want the sources, not quickjs's own targets
  FetchContent_Declare(quickjs GIT_REPOSITORY https://github.com/quickjs-ng/quickjs.git GIT_TAG v0.10.1 GIT_SHALLOW TRUE SOURCE_SUBDIR _none)
  FetchContent_MakeAvailable(quickjs)
endif()
add_library(dris_qjs STATIC
  ${quickjs_SOURCE_DIR}/cutils.c ${quickjs_SOURCE_DIR}/libregexp.c ${quickjs_SOURCE_DIR}/libunicode.c
  ${quickjs_SOURCE_DIR}/quickjs.c ${quickjs_SOURCE_DIR}/xsum.c)
target_include_directories(dris_qjs PUBLIC ${quickjs_SOURCE_DIR})
set_target_properties(dris_qjs PROPERTIES C_STANDARD 11 C_STANDARD_REQUIRED ON)
target_compile_definitions(dris_qjs PRIVATE _GNU_SOURCE $<$<BOOL:${WIN32}>:WIN32_LEAN_AND_MEAN>)
if(MSVC)
  target_compile_options(dris_qjs PRIVATE /W0 /experimental:c11atomics)
else()
  target_compile_options(dris_qjs PRIVATE -w)
  find_library(M_LIB m)
  if(M_LIB)
    target_link_libraries(dris_qjs PUBLIC ${M_LIB})
  endif()
endif()
find_package(Threads REQUIRED)
target_link_libraries(dris_qjs PUBLIC Threads::Threads)

# ─── dris-core: the engine (no framework code) ───
add_library(dris_core STATIC
  core/sources.cpp core/voices.cpp core/fx.cpp core/mixer.cpp core/radio.cpp core/json.cpp core/script.cpp core/engine.cpp core/wav.cpp)
target_include_directories(dris_core PUBLIC core)
target_link_libraries(dris_core PUBLIC dris_qjs)
if(NOT MSVC)
  target_compile_options(dris_core PRIVATE -Wall -Wno-unused-parameter)
endif()

if(DRIS_BUILD_TOOLS)
  add_executable(dris-render tools/dris-render.cpp)
  target_link_libraries(dris-render PRIVATE dris_core)
endif()

# ─── the plugin ───
if(DRIS_BUILD_PLUGIN)
  if(DRIS_JUCE_DIR)
    add_subdirectory(${DRIS_JUCE_DIR} juce EXCLUDE_FROM_ALL)
  else()
    FetchContent_Declare(juce GIT_REPOSITORY https://github.com/juce-framework/JUCE.git GIT_TAG 8.0.4 GIT_SHALLOW TRUE)
    FetchContent_MakeAvailable(juce)
  endif()
  add_subdirectory(plugin)
endif()
