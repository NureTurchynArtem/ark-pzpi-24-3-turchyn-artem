#pragma once

#include <cstdint>

namespace iot {

/** Розпізнана подія фізичної кнопки апаратного помічника (FE-12) */
enum class ButtonAction : uint8_t {
  NONE = 0,
  SHORT_PRESS = 1,
  DOUBLE_PRESS = 2,
  LONG_PRESS = 3
};

/**
 * Обробник кнопки з програмним усуненням брязкоту контактів та розпізнаванням
 * короткого, подвійного і довгого натискання.
 */
class ButtonProcessor {
 public:
  ButtonProcessor(uint32_t debounceMs = 35,
                  uint32_t doubleClickWindowMs = 320,
                  uint32_t longPressMs = 800);

  /** Скидає внутрішній стан обробника */
  void reset();

  /**
   * Оновлює стан за сирим логічним рівнем кнопки (true — натиснуто) у момент
   * nowMs і повертає розпізнану дію або NONE
   */
  ButtonAction update(bool rawPressed, uint32_t nowMs);

  bool isPressed() const { return stablePressed_; }

 private:
  uint32_t debounceMs_;
  uint32_t doubleClickWindowMs_;
  uint32_t longPressMs_;

  bool lastRaw_;
  uint32_t lastRawChangeMs_;
  bool stablePressed_;

  uint32_t pressStartMs_;
  bool longReported_;
  uint8_t pendingClicks_;
  uint32_t lastReleaseMs_;
};

}  // namespace iot
