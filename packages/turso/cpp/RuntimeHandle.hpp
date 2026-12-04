#pragma once
#include <NitroModules/JSIConverter.hpp>
namespace margelo::nitro::turso { struct RuntimeHandle { facebook::jsi::Runtime* runtime; }; }
namespace margelo::nitro {
template<> struct JSIConverter<turso::RuntimeHandle> final {
  static turso::RuntimeHandle fromJSI(facebook::jsi::Runtime& rt, const facebook::jsi::Value&) { return {&rt}; }
  static bool canConvert(facebook::jsi::Runtime&, const facebook::jsi::Value& value) { return value.isNumber() && value.asNumber() == 0; }
};
}
