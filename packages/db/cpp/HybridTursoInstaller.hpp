#pragma once
#include <FlyckDb/HybridTursoInstallerSpec.hpp>
#include "RuntimeHandle.hpp"
namespace margelo::nitro::flyck_db {
std::string databaseDirectory();
class HybridTursoInstaller final : public HybridTursoInstallerSpec {
public:
  void install(RuntimeHandle handle) override;
};
}
