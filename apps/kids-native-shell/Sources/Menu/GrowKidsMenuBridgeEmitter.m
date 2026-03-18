#import <Foundation/Foundation.h>
#import <React/RCTBridgeModule.h>
#import <React/RCTEventEmitter.h>

#import "GrowKids-Swift.h"

@interface GrowKidsMenuBridgeEmitter : RCTEventEmitter <RCTBridgeModule>
@property (nonatomic, assign) BOOL isObserving;
@end

@implementation GrowKidsMenuBridgeEmitter

RCT_EXPORT_MODULE(GrowKidsMenuBridge)

- (NSArray<NSString *> *)supportedEvents
{
  return @[ @"menuStateChanged", @"menuRequestResult" ];
}

- (void)startObserving
{
  self.isObserving = YES;
  NSNotificationCenter *center = NSNotificationCenter.defaultCenter;
  [center addObserver:self
             selector:@selector(handleMenuStateChanged:)
                 name:GrowKidsMenuBridgeStore.stateDidChangeNotificationName
               object:nil];
  [center addObserver:self
             selector:@selector(handleMenuRequestResult:)
                 name:GrowKidsMenuBridgeStore.requestResultNotificationName
               object:nil];
}

- (void)stopObserving
{
  self.isObserving = NO;
  [NSNotificationCenter.defaultCenter removeObserver:self];
}

- (dispatch_queue_t)methodQueue
{
  return dispatch_get_main_queue();
}

RCT_EXPORT_METHOD(closeMenu)
{
  [[GrowKidsMenuBridgeStore sharedStore] closeMenu];
}

RCT_EXPORT_METHOD(refreshSnapshot)
{
  [[GrowKidsMenuBridgeStore sharedStore] refreshSnapshot];
}

RCT_EXPORT_METHOD(requestTicket:(NSString *)ticketDefinitionId)
{
  [[GrowKidsMenuBridgeStore sharedStore] requestTicket:ticketDefinitionId];
}

RCT_EXPORT_METHOD(requestActionCredit:(NSString *)actionDefinitionId noteText:(NSString *)noteText)
{
  [[GrowKidsMenuBridgeStore sharedStore] requestActionCredit:actionDefinitionId noteText:noteText];
}

- (void)handleMenuStateChanged:(NSNotification *)notification
{
  if (!self.isObserving) {
    return;
  }

  [self sendEventWithName:@"menuStateChanged" body:notification.userInfo ?: @{}];
}

- (void)handleMenuRequestResult:(NSNotification *)notification
{
  if (!self.isObserving) {
    return;
  }

  [self sendEventWithName:@"menuRequestResult" body:notification.userInfo ?: @{}];
}

@end
