#pragma once
#include <FlyckTurso/HybridTursoInstallerSpec.hpp>
#include "RuntimeHandle.hpp"
namespace margelo::nitro::turso {
std::string databaseDirectory();
class HybridTursoInstaller final : public HybridTursoInstallerSpec {
public:
  void install(RuntimeHandle handle) override;
};
}
