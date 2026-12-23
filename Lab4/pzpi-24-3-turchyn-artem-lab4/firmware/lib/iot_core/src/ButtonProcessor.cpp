#include "ButtonProcessor.h"

namespace iot {

ButtonProcessor::ButtonProcessor(uint32_t debounceMs,
                                 uint32_t doubleClickWindowMs,
                                 uint32_t longPressMs)
    : debounceMs_(debounceMs),
      doubleClickWindowMs_(doubleClickWindowMs),
      longPressMs_(longPressMs),
      lastRaw_(false),
      lastRawChangeMs_(0),
      stablePressed_(false),
      pressStartMs_(0),
      longReported_(false),
      pendingClicks_(0),
      lastReleaseMs_(0) {}

void ButtonProcessor::reset() {
  lastRaw_ = false;
  lastRawChangeMs_ = 0;
  stablePressed_ = false;
  pressStartMs_ = 0;
  longReported_ = false;
  pendingClicks_ = 0;
  lastReleaseMs_ = 0;
}

ButtonAction ButtonProcessor::update(bool rawPressed, uint32_t nowMs) {
  if (rawPressed != lastRaw_) {
    lastRaw_ = rawPressed;
    lastRawChangeMs_ = nowMs;
  }

  // Підтверджуємо зміну стану лише після стабілізації контактів
  if ((nowMs - lastRawChangeMs_) >= debounceMs_ && rawPressed != stablePressed_) {
    stablePressed_ = rawPressed;
    if (stablePressed_) {
      pressStartMs_ = nowMs;
      longReported_ = false;
    } else if (!longReported_) {
      pendingClicks_ += 1;
      lastReleaseMs_ = nowMs;
      if (pendingClicks_ >= 2) {
        pendingClicks_ = 0;
        return ButtonAction::DOUBLE_PRESS;
      }
    }
  }

  // Виявлення довгого натискання без очікування відпускання кнопки
  if (stablePressed_ && !longReported_ && (nowMs - pressStartMs_) >= longPressMs_) {
    longReported_ = true;
    pendingClicks_ = 0;
    return ButtonAction::LONG_PRESS;
  }

  // Завершення вікна очікування другого натискання → коротке натискання
  if (!stablePressed_ && pendingClicks_ == 1 &&
      (nowMs - lastReleaseMs_) >= doubleClickWindowMs_) {
    pendingClicks_ = 0;
    return ButtonAction::SHORT_PRESS;
  }

  return ButtonAction::NONE;
}

}  // namespace iot
