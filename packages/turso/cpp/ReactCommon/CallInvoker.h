#pragma once
#include <NitroModules/Dispatcher.hpp>
#include <functional>
#include <memory>
// Turso uses only invokeAsync for its optional logger. No React Native dependency.
namespace facebook::react {
class CallInvoker final {
  std::weak_ptr<margelo::nitro::Dispatcher> dispatcher;
  jsi::Runtime& runtime;
public:
  CallInvoker(jsi::Runtime& rt) : dispatcher(margelo::nitro::Dispatcher::getRuntimeGlobalDispatcher(rt)), runtime(rt) {}
  void invokeAsync(std::function<void(jsi::Runtime&)>&& fn) {
    if (auto target = dispatcher.lock()) {
      auto weak = dispatcher;
      auto* rt = &runtime;
      target->runAsync([weak, rt, fn = std::move(fn)]() {
        if (auto active = weak.lock()) active->withJSEntry(*rt, [&] { fn(*rt); });
      });
    }
  }
};
}
