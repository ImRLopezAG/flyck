#include "HybridTursoInstaller.hpp"
#include "TursoHostObject.h"
namespace margelo::nitro::flyck_db {
void HybridTursoInstaller::install(RuntimeHandle handle) {
  auto& rt = *handle.runtime;
  if (!rt.global().getProperty(rt, "__TursoProxy").isUndefined()) return;
  auto invoker = std::make_shared<facebook::react::CallInvoker>(rt);
  auto path = databaseDirectory();
  ::turso::install(rt, invoker, path.c_str());
}
}
