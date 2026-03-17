#import <Foundation/Foundation.h>

void GrowKidsSendEvent(const char *json) {
    if (json == NULL) {
        return;
    }

    NSString *payload = [NSString stringWithUTF8String:json];
    if (payload == nil) {
        return;
    }

    dispatch_async(dispatch_get_main_queue(), ^{
        [[NSNotificationCenter defaultCenter] postNotificationName:@"GrowKidsUnityBridgeDidReceiveEvent"
                                                            object:nil
                                                          userInfo:@{ @"json": payload }];
    });
}
