//go:build darwin && cgo

#import <Cocoa/Cocoa.h>
#import <WebKit/WebKit.h>

@interface TTApp : NSObject <NSApplicationDelegate, NSWindowDelegate, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate>
@property(strong) NSWindow *window;
@property(strong) WKWebView *web;
@property(strong) NSURL *home;
@property(strong) NSString *shot;
@property(strong) NSMutableDictionary<NSValue *, NSURL *> *files;
@property BOOL closing;
@end

static TTApp *tt;

@implementation TTApp
- (void)applicationDidFinishLaunching:(NSNotification *)n {
  WKWebViewConfiguration *c = [WKWebViewConfiguration new];
  [c.preferences setValue:@YES forKey:@"fullScreenEnabled"];
  NSRect r = NSMakeRect(0, 0, 1440, 900), s = NSScreen.mainScreen.visibleFrame;
  r.size.width = MIN(r.size.width, s.size.width); r.size.height = MIN(r.size.height, s.size.height);
  self.window = [[NSWindow alloc] initWithContentRect:r styleMask:NSWindowStyleMaskTitled | NSWindowStyleMaskClosable | NSWindowStyleMaskMiniaturizable | NSWindowStyleMaskResizable backing:NSBackingStoreBuffered defer:NO];
  self.window.title = @"Training Trade"; self.window.releasedWhenClosed = NO; self.window.delegate = self; self.window.minSize = NSMakeSize(900, 600);
  self.window.appearance = [NSAppearance appearanceNamed:NSAppearanceNameDarkAqua]; self.window.backgroundColor = [NSColor colorWithRed:.137 green:.145 blue:.149 alpha:1];
  self.window.titlebarAppearsTransparent = YES; self.window.collectionBehavior = NSWindowCollectionBehaviorFullScreenPrimary;
  self.web = [[WKWebView alloc] initWithFrame:r configuration:c]; self.web.navigationDelegate = self; self.web.UIDelegate = self; self.web.allowsMagnification = NO;
  [self.web setValue:@NO forKey:@"drawsBackground"];
  self.window.contentView = self.web; [self.window center]; [self.window setFrameAutosaveName:@"main"];
  [self.window makeKeyAndOrderFront:nil]; [self.window makeFirstResponder:self.web]; [NSApp activateIgnoringOtherApps:YES];
  self.files = [NSMutableDictionary new]; [self.web loadRequest:[NSURLRequest requestWithURL:self.home]];
}
- (BOOL)applicationShouldTerminateAfterLastWindowClosed:(NSApplication *)a { return YES; }
- (BOOL)applicationShouldHandleReopen:(NSApplication *)a hasVisibleWindows:(BOOL)v { [self show]; return NO; }
- (void)show { if (self.window.miniaturized) [self.window deminiaturize:nil]; [self.window makeKeyAndOrderFront:nil]; [NSApp activateIgnoringOtherApps:YES]; }

// перед закриттям сторінка дописує останні зміни
- (NSApplicationTerminateReply)applicationShouldTerminate:(NSApplication *)a {
  if (self.closing) return NSTerminateNow; self.closing = YES; __block BOOL done = NO;
  void (^end)(void) = ^{ if (!done) { done = YES; [NSApp replyToApplicationShouldTerminate:YES]; } };
  [self.web callAsyncJavaScript:@"if (window.ttFlush) await window.ttFlush()" arguments:nil inFrame:nil inContentWorld:WKContentWorld.pageWorld completionHandler:^(id v, NSError *e) { end(); }];
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 2 * NSEC_PER_SEC), dispatch_get_main_queue(), end);
  return NSTerminateLater;
}
- (BOOL)windowShouldClose:(NSWindow *)w { [NSApp terminate:nil]; return NO; }

// у вікні лише сама програма; зовнішні посилання відкриває браузер
- (BOOL)ours:(NSURL *)u { return [u.host isEqual:self.home.host] && [u.port isEqual:self.home.port]; }
- (void)webView:(WKWebView *)w decidePolicyForNavigationAction:(WKNavigationAction *)a decisionHandler:(void (^)(WKNavigationActionPolicy))h {
  NSURL *u = a.request.URL;
  if (a.shouldPerformDownload) return h(WKNavigationActionPolicyDownload);
  if ([self ours:u] || [@[ @"about", @"blob", @"data" ] containsObject:u.scheme]) return h(WKNavigationActionPolicyAllow);
  if ([@[ @"https", @"http" ] containsObject:u.scheme] && a.navigationType == WKNavigationTypeLinkActivated) [NSWorkspace.sharedWorkspace openURL:u];
  h(WKNavigationActionPolicyCancel);
}
- (void)webView:(WKWebView *)w decidePolicyForNavigationResponse:(WKNavigationResponse *)r decisionHandler:(void (^)(WKNavigationResponsePolicy))h {
  NSString *d = [r.response isKindOfClass:NSHTTPURLResponse.class] ? [(NSHTTPURLResponse *)r.response valueForHTTPHeaderField:@"Content-Disposition"] : nil;
  h([d hasPrefix:@"attachment"] || !r.canShowMIMEType ? WKNavigationResponsePolicyDownload : WKNavigationResponsePolicyAllow);
}
- (WKWebView *)webView:(WKWebView *)w createWebViewWithConfiguration:(WKWebViewConfiguration *)c forNavigationAction:(WKNavigationAction *)a windowFeatures:(WKWindowFeatures *)f {
  NSURL *u = a.request.URL; if ([@[ @"https", @"http" ] containsObject:u.scheme]) [NSWorkspace.sharedWorkspace openURL:u]; return nil;
}
- (void)webView:(WKWebView *)w navigationAction:(WKNavigationAction *)a didBecomeDownload:(WKDownload *)d { d.delegate = self; }
- (void)webView:(WKWebView *)w navigationResponse:(WKNavigationResponse *)r didBecomeDownload:(WKDownload *)d { d.delegate = self; }
- (void)download:(WKDownload *)d decideDestinationUsingResponse:(NSURLResponse *)r suggestedFilename:(NSString *)name completionHandler:(void (^)(NSURL *))h {
  NSSavePanel *p = [NSSavePanel savePanel]; p.nameFieldStringValue = name;
  [p beginSheetModalForWindow:self.window completionHandler:^(NSModalResponse x) {
    if (x != NSModalResponseOK) return h(nil);
    [NSFileManager.defaultManager removeItemAtURL:p.URL error:nil]; self.files[[NSValue valueWithNonretainedObject:d]] = p.URL; h(p.URL);
  }];
}
- (void)downloadDidFinish:(WKDownload *)d { NSValue *k = [NSValue valueWithNonretainedObject:d]; NSURL *u = self.files[k]; [self.files removeObjectForKey:k]; if (u) [NSWorkspace.sharedWorkspace activateFileViewerSelectingURLs:@[ u ]]; }

- (void)webView:(WKWebView *)w runOpenPanelWithParameters:(WKOpenPanelParameters *)o initiatedByFrame:(WKFrameInfo *)f completionHandler:(void (^)(NSArray<NSURL *> *))h {
  NSOpenPanel *p = [NSOpenPanel openPanel]; p.allowsMultipleSelection = o.allowsMultipleSelection; p.canChooseDirectories = NO;
  [p beginSheetModalForWindow:self.window completionHandler:^(NSModalResponse x) { h(x == NSModalResponseOK ? p.URLs : nil); }];
}
- (void)webView:(WKWebView *)w runJavaScriptAlertPanelWithMessage:(NSString *)m initiatedByFrame:(WKFrameInfo *)f completionHandler:(void (^)(void))h { NSAlert *a = [NSAlert new]; a.messageText = m; [a beginSheetModalForWindow:self.window completionHandler:^(NSModalResponse r) { h(); }]; }
- (void)webView:(WKWebView *)w runJavaScriptConfirmPanelWithMessage:(NSString *)m initiatedByFrame:(WKFrameInfo *)f completionHandler:(void (^)(BOOL))h {
  NSAlert *a = [NSAlert new]; a.messageText = m; [a addButtonWithTitle:@"Так"]; [a addButtonWithTitle:@"Скасувати"]; [a beginSheetModalForWindow:self.window completionHandler:^(NSModalResponse r) { h(r == NSAlertFirstButtonReturn); }];
}
// двигун міг ще не встигнути відкрити порт, або сторінка впала — пробуємо знову
- (void)retry { dispatch_after(dispatch_time(DISPATCH_TIME_NOW, NSEC_PER_SEC / 2), dispatch_get_main_queue(), ^{ [self.web loadRequest:[NSURLRequest requestWithURL:self.home]]; }); }
- (void)webView:(WKWebView *)w didFailProvisionalNavigation:(WKNavigation *)n withError:(NSError *)e { if (e.code != NSURLErrorCancelled && e.code != 102) [self retry]; }
- (void)webViewWebContentProcessDidTerminate:(WKWebView *)w { [self retry]; }
- (void)webView:(WKWebView *)w didFinishNavigation:(WKNavigation *)n {
  if (!self.shot.length) return; // знімок для перевірки збірки
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 4 * NSEC_PER_SEC), dispatch_get_main_queue(), ^{
    [w takeSnapshotWithConfiguration:nil completionHandler:^(NSImage *i, NSError *e) {
      NSBitmapImageRep *b = [[NSBitmapImageRep alloc] initWithData:i.TIFFRepresentation]; [[b representationUsingType:NSBitmapImageFileTypePNG properties:@{}] writeToFile:self.shot atomically:YES];
      NSLog(@"snapshot %@ policy %ld", e ?: @"ok", (long)NSApp.activationPolicy); [NSApp terminate:nil];
    }];
  });
}
@end

static NSMenuItem *item(NSString *t, SEL s, NSString *k) { return [[NSMenuItem alloc] initWithTitle:t action:s keyEquivalent:k]; }
static void menu(NSMenu *bar, NSString *t, NSArray<NSMenuItem *> *L) { NSMenu *m = [[NSMenu alloc] initWithTitle:t]; for (NSMenuItem *i in L) [m addItem:i]; NSMenuItem *h = [NSMenuItem new]; h.submenu = m; [bar addItem:h]; }

void ttRun(const char *url, const void *icon, int len, const char *shot) {
  @autoreleasepool {
    NSProcessInfo.processInfo.processName = @"Training Trade"; [NSApplication sharedApplication]; [NSApp setActivationPolicy:NSApplicationActivationPolicyRegular];
    NSApp.applicationIconImage = [[NSImage alloc] initWithData:[NSData dataWithBytes:icon length:len]];
    tt = [TTApp new]; tt.home = [NSURL URLWithString:@(url)]; tt.shot = @(shot); NSApp.delegate = tt; NSMenu *b = [NSMenu new];
    NSMenuItem *others = item(@"Сховати інші", @selector(hideOtherApplications:), @"h"); others.keyEquivalentModifierMask = NSEventModifierFlagCommand | NSEventModifierFlagOption;
    NSMenuItem *full = item(@"На весь екран", @selector(toggleFullScreen:), @"f"); full.keyEquivalentModifierMask = NSEventModifierFlagCommand | NSEventModifierFlagControl;
    menu(b, @"Training Trade", @[ item(@"Сховати Training Trade", @selector(hide:), @"h"), others, NSMenuItem.separatorItem, item(@"Завершити Training Trade", @selector(terminate:), @"q") ]);
    menu(b, @"Правка", @[ item(@"Вирізати", @selector(cut:), @"x"), item(@"Копіювати", @selector(copy:), @"c"), item(@"Вставити", @selector(paste:), @"v"), item(@"Виділити все", @selector(selectAll:), @"a") ]);
    menu(b, @"Вікно", @[ item(@"Згорнути", @selector(performMiniaturize:), @"m"), full, item(@"Закрити", @selector(performClose:), @"w") ]);
    NSApp.mainMenu = b; [NSApp run];
  }
}
void ttShow(void) { dispatch_async(dispatch_get_main_queue(), ^{ [tt show]; }); }
