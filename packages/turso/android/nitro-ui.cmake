set(TURSO_ROOT "${CMAKE_CURRENT_LIST_DIR}/..")
file(GLOB TURSO_HOST_OBJECTS "${TURSO_ROOT}/vendor/cpp/*.cpp")
target_sources(FlyckTurso PRIVATE ${TURSO_HOST_OBJECTS})
target_include_directories(FlyckTurso PRIVATE "${TURSO_ROOT}/vendor/cpp" "${TURSO_ROOT}/vendor/libs/android")
add_library(turso_sync_sdk_kit SHARED IMPORTED)
set_target_properties(turso_sync_sdk_kit PROPERTIES
  IMPORTED_LOCATION "${TURSO_ROOT}/vendor/libs/android/${ANDROID_ABI}/libturso_sync_sdk_kit.so"
  IMPORTED_NO_SONAME TRUE)
target_link_libraries(FlyckTurso turso_sync_sdk_kit android log)
target_link_options(FlyckTurso PUBLIC "-Wl,-z,max-page-size=16384")
