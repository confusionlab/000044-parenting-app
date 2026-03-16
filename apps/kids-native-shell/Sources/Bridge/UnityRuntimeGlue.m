#import <mach-o/dyld.h>

const struct mach_header_64 *GrowKidsGetExecuteHeader(void) {
  return (const struct mach_header_64 *)_dyld_get_image_header(0);
}
