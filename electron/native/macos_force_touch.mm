#define NAPI_VERSION 8
#include <node_api.h>
#import <Cocoa/Cocoa.h>
#include <cmath>
#include <cstdint>

namespace {

struct PressurePayload {
  double pressure;
  int32_t stage;
  double stageTransition;
  bool isEnd;
  double timestampMs;
};

static id g_eventMonitor = nil;
static __weak NSWindow *g_targetWindow = nil;
static NSPressureConfiguration *g_genericConfig = nil;
static napi_threadsafe_function g_tsfn = nullptr;
static bool g_drawingModeEnabled = false;
static bool g_hasSeenPressureInStroke = false;
static bool g_lastEmittedActive = false;
static NSInteger g_lastStage = -1;
static float g_lastPressure = -1.0f;
static float g_lastStageTransition = 0.0f;

static double NowMs() {
  return [[NSDate date] timeIntervalSince1970] * 1000.0;
}

static void ApplyPressureConfigRecursive(NSView *view, NSPressureConfiguration *config) {
  if (!view) return;
  if ([view respondsToSelector:@selector(setPressureConfiguration:)]) {
    view.pressureConfiguration = config;
  }
  NSArray<NSView *> *subviews = [view.subviews copy];
  for (NSView *sub in subviews) {
    ApplyPressureConfigRecursive(sub, config);
  }
}

static NSWindow *ResolveWindowFromHandle(void *ptr) {
  if (!ptr) return nil;
  id obj = (__bridge id)ptr;
  if ([obj isKindOfClass:[NSWindow class]]) {
    return (NSWindow *)obj;
  }
  if ([obj isKindOfClass:[NSView class]]) {
    return [(NSView *)obj window];
  }
  return nil;
}

static void CallJsPressure(napi_env env, napi_value js_cb, void * /*context*/, void *data) {
  PressurePayload *payload = static_cast<PressurePayload *>(data);
  if (!payload) return;

  if (env != nullptr && js_cb != nullptr) {
    napi_value obj = nullptr;
    if (napi_create_object(env, &obj) == napi_ok) {
      napi_value vPressure = nullptr;
      napi_value vStage = nullptr;
      napi_value vTransition = nullptr;
      napi_value vPhase = nullptr;
      napi_value vTimestamp = nullptr;

      napi_create_double(env, payload->pressure, &vPressure);
      napi_create_int32(env, payload->stage, &vStage);
      napi_create_double(env, payload->stageTransition, &vTransition);
      napi_create_string_utf8(
          env, payload->isEnd ? "end" : "change", NAPI_AUTO_LENGTH, &vPhase);
      napi_create_double(env, payload->timestampMs, &vTimestamp);

      napi_set_named_property(env, obj, "pressure", vPressure);
      napi_set_named_property(env, obj, "stage", vStage);
      napi_set_named_property(env, obj, "stageTransition", vTransition);
      napi_set_named_property(env, obj, "phase", vPhase);
      napi_set_named_property(env, obj, "timestamp", vTimestamp);

      napi_value undefinedVal = nullptr;
      napi_get_undefined(env, &undefinedVal);
      napi_value argv[1] = {obj};
      napi_call_function(env, undefinedVal, js_cb, 1, argv, nullptr);
    }
  }

  delete payload;
}

static void EmitPayload(double pressure, int32_t stage, double stageTransition, bool isEnd) {
  if (!g_tsfn) return;
  auto *payload = new PressurePayload{
      pressure,
      stage,
      stageTransition,
      isEnd,
      NowMs(),
  };
  napi_status status =
      napi_call_threadsafe_function(g_tsfn, payload, napi_tsfn_nonblocking);
  if (status != napi_ok) {
    delete payload;
  }
}

static void EnsureGenericConfig() {
  if (!g_genericConfig) {
    g_genericConfig = [[NSPressureConfiguration alloc]
        initWithPressureBehavior:NSPressureBehaviorPrimaryGeneric];
  }
}

static void TeardownMonitorInternal() {
  if (g_eventMonitor) {
    [NSEvent removeMonitor:g_eventMonitor];
    g_eventMonitor = nil;
  }
  NSWindow *win = g_targetWindow;
  if (win && win.contentView) {
    ApplyPressureConfigRecursive(win.contentView, nil);
  }
  g_drawingModeEnabled = false;
  g_hasSeenPressureInStroke = false;
  g_lastEmittedActive = false;
  g_lastStage = -1;
  g_lastPressure = -1.0f;
  g_lastStageTransition = 0.0f;

  if (g_tsfn) {
    napi_threadsafe_function tsfn = g_tsfn;
    g_tsfn = nullptr;
    napi_release_threadsafe_function(tsfn, napi_tsfn_abort);
  }
}

static void EnvCleanupHook(void * /*arg*/) {
  TeardownMonitorInternal();
}

static napi_value StartPressureMonitor(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value argv[1] = {nullptr};
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);

  napi_value result = nullptr;
  if (argc < 1) {
    napi_get_boolean(env, false, &result);
    return result;
  }

  napi_valuetype cbType = napi_undefined;
  napi_typeof(env, argv[0], &cbType);
  if (cbType != napi_function) {
    napi_get_boolean(env, false, &result);
    return result;
  }

  TeardownMonitorInternal();
  EnsureGenericConfig();

  napi_value resourceName = nullptr;
  napi_create_string_utf8(env, "kalem:macos-force-touch", NAPI_AUTO_LENGTH, &resourceName);

  napi_status tsfnStatus = napi_create_threadsafe_function(
      env,
      argv[0],
      nullptr,
      resourceName,
      64, // bounded queue prevents unbounded growth under high frequency events
      1,
      nullptr,
      nullptr,
      nullptr,
      CallJsPressure,
      &g_tsfn);

  if (tsfnStatus != napi_ok || !g_tsfn) {
    g_tsfn = nullptr;
    napi_get_boolean(env, false, &result);
    return result;
  }

  // Do not keep Node's event loop alive solely for this passive monitor
  napi_unref_threadsafe_function(env, g_tsfn);

  NSEventMask mask = NSEventMaskPressure | NSEventMaskLeftMouseDown |
                     NSEventMaskLeftMouseDragged | NSEventMaskLeftMouseUp;

  g_eventMonitor = [NSEvent
      addLocalMonitorForEventsMatchingMask:mask
                                   handler:^NSEvent *_Nullable(NSEvent *_Nonnull event) {
                                     if (!g_drawingModeEnabled) {
                                       return event;
                                     }

                                     NSWindow *targetWin = g_targetWindow;
                                     if (targetWin != nil && event.window != nil &&
                                         event.window != targetWin) {
                                       return event;
                                     }

                                     // Let native stylus/tablet events flow untouched through Chromium PointerEvent
                                     NSEventSubtype subtype = event.subtype;
                                     if (subtype == NSEventSubtypeTabletPoint ||
                                         subtype == NSEventSubtypeTabletProximity) {
                                       return event;
                                     }

                                     NSEventType type = event.type;

                                     if (type == NSEventTypeLeftMouseDown) {
                                       g_hasSeenPressureInStroke = false;
                                       g_lastStage = -1;
                                       g_lastPressure = -1.0f;
                                       g_lastStageTransition = 0.0f;
                                       if (g_genericConfig) {
                                         [g_genericConfig set];
                                       }
                                       return event;
                                     }

                                     if (type == NSEventTypePressure) {
                                       float pressure = event.pressure;
                                       NSInteger stage = event.stage;
                                       float transition = (float)event.stageTransition;

                                       if (stage > 0) {
                                         g_hasSeenPressureInStroke = true;
                                         bool sameStage = (stage == g_lastStage);
                                         bool samePressure =
                                             fabsf(pressure - g_lastPressure) < 0.004f;
                                         bool sameTransition =
                                             fabsf(transition - g_lastStageTransition) < 0.01f;
                                         if (!sameStage || !samePressure || !sameTransition) {
                                           g_lastStage = stage;
                                           g_lastPressure = pressure;
                                           g_lastStageTransition = transition;
                                           g_lastEmittedActive = true;
                                           EmitPayload(
                                               static_cast<double>(pressure),
                                               static_cast<int32_t>(stage),
                                               static_cast<double>(transition),
                                               false);
                                         }
                                       } else {
                                         g_hasSeenPressureInStroke = false;
                                         g_lastStage = 0;
                                         g_lastPressure = 0.0f;
                                         g_lastStageTransition = 0.0f;
                                         if (g_lastEmittedActive) {
                                           g_lastEmittedActive = false;
                                           EmitPayload(0.0, 0, 0.0, true);
                                         }
                                       }
                                       return event;
                                     }

                                     if (type == NSEventTypeLeftMouseDragged) {
                                       // Only forward drag pressure if this stroke already emitted genuine
                                       // Force Touch NSEventTypePressure samples (ignores standard mice).
                                       if (g_hasSeenPressureInStroke) {
                                         float pressure = event.pressure;
                                         if (pressure > 0.0f &&
                                             fabsf(pressure - g_lastPressure) >= 0.008f) {
                                           g_lastPressure = pressure;
                                           NSInteger stage = g_lastStage > 0 ? g_lastStage : 1;
                                           EmitPayload(
                                               static_cast<double>(pressure),
                                               static_cast<int32_t>(stage),
                                               static_cast<double>(g_lastStageTransition),
                                               false);
                                         }
                                       }
                                       return event;
                                     }

                                     if (type == NSEventTypeLeftMouseUp) {
                                       g_hasSeenPressureInStroke = false;
                                       g_lastStage = -1;
                                       g_lastPressure = -1.0f;
                                       g_lastStageTransition = 0.0f;
                                       if (g_lastEmittedActive) {
                                         g_lastEmittedActive = false;
                                         EmitPayload(0.0, 0, 0.0, true);
                                       }
                                       return event;
                                     }

                                     return event;
                                   }];

  napi_get_boolean(env, g_eventMonitor != nil, &result);
  return result;
}

static napi_value SetDrawingPressureMode(napi_env env, napi_callback_info info) {
  size_t argc = 2;
  napi_value argv[2] = {nullptr, nullptr};
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);

  napi_value result = nullptr;
  if (argc < 2) {
    napi_get_boolean(env, false, &result);
    return result;
  }

  bool isBuffer = false;
  napi_is_buffer(env, argv[0], &isBuffer);
  bool enabled = false;
  napi_get_value_bool(env, argv[1], &enabled);

  if (isBuffer) {
    void *bufData = nullptr;
    size_t bufLen = 0;
    if (napi_get_buffer_info(env, argv[0], &bufData, &bufLen) == napi_ok &&
        bufData != nullptr && bufLen >= sizeof(void *)) {
      void *rawHandle = *reinterpret_cast<void **>(bufData);
      NSWindow *win = ResolveWindowFromHandle(rawHandle);
      if (win) {
        g_targetWindow = win;
        EnsureGenericConfig();
        if (win.contentView) {
          ApplyPressureConfigRecursive(win.contentView, enabled ? g_genericConfig : nil);
        }
      }
    }
  } else if (!enabled) {
    NSWindow *win = g_targetWindow;
    if (win && win.contentView) {
      ApplyPressureConfigRecursive(win.contentView, nil);
    }
  }

  g_drawingModeEnabled = enabled;
  if (!enabled) {
    g_hasSeenPressureInStroke = false;
    g_lastStage = -1;
    g_lastPressure = -1.0f;
    g_lastStageTransition = 0.0f;
    if (g_lastEmittedActive) {
      g_lastEmittedActive = false;
      EmitPayload(0.0, 0, 0.0, true);
    }
  }

  napi_get_boolean(env, true, &result);
  return result;
}

static napi_value StopPressureMonitor(napi_env env, napi_callback_info /*info*/) {
  TeardownMonitorInternal();
  napi_value result = nullptr;
  napi_get_boolean(env, true, &result);
  return result;
}

static napi_value Init(napi_env env, napi_value exports) {
  napi_add_env_cleanup_hook(env, EnvCleanupHook, nullptr);

  napi_value fnStart = nullptr;
  napi_value fnSetMode = nullptr;
  napi_value fnStop = nullptr;

  napi_create_function(env, "startPressureMonitor", NAPI_AUTO_LENGTH, StartPressureMonitor, nullptr, &fnStart);
  napi_create_function(env, "setDrawingPressureMode", NAPI_AUTO_LENGTH, SetDrawingPressureMode, nullptr, &fnSetMode);
  napi_create_function(env, "stopPressureMonitor", NAPI_AUTO_LENGTH, StopPressureMonitor, nullptr, &fnStop);

  napi_set_named_property(env, exports, "startPressureMonitor", fnStart);
  napi_set_named_property(env, exports, "setDrawingPressureMode", fnSetMode);
  napi_set_named_property(env, exports, "stopPressureMonitor", fnStop);

  return exports;
}

} // namespace

NAPI_MODULE(NODE_GYP_MODULE_NAME, Init)
