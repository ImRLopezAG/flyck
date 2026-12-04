#import <Foundation/Foundation.h>
#include <string>
namespace margelo::nitro::turso {
std::string databaseDirectory() {
  NSURL* directory = [[NSFileManager defaultManager] URLForDirectory:NSApplicationSupportDirectory inDomain:NSUserDomainMask appropriateForURL:nil create:YES error:nil];
  if (!directory) throw std::runtime_error("Cannot create Turso database directory");
  return directory.path.UTF8String;
}
}
