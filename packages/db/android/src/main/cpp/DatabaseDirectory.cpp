#include <fbjni/fbjni.h>
#include <string>
namespace margelo::nitro::flyck_db {
using namespace facebook::jni;
struct JavaFile : JavaClass<JavaFile> { static constexpr auto kJavaDescriptor = "Ljava/io/File;"; };
struct Application : JavaClass<Application> { static constexpr auto kJavaDescriptor = "Landroid/app/Application;"; };
std::string databaseDirectory() {
  auto thread = findClassStatic("android/app/ActivityThread");
  auto application = thread->getStaticMethod<local_ref<Application>()>("currentApplication")(thread);
  if (!application) throw std::runtime_error("Turso requires an application context");
  auto file = application->getClass()->getMethod<local_ref<JavaFile>()>("getFilesDir")(application);
  return file->getClass()->getMethod<local_ref<JString>()>("getAbsolutePath")(file)->toStdString();
}
}
