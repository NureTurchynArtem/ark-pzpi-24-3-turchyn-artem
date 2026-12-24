#pragma once

#include <Arduino.h>

#include <cstdint>

namespace iot {

/** Одне клацання енкодера: напрямок (+1 або -1) і час */
struct EncoderPulse {
  int8_t direction;
  uint32_t atMs;
};

/** Зчитує органи керування пристрою: кнопки, енкодер, датчик і батарею */
class InputPanel {
 public:
  /** Налаштовує виводи та переривання енкодера */
  void begin();

  bool isActionPressed() const;
  bool isKnobPressed() const;

  /** Забирає наступне клацання енкодера з черги; false, якщо черга порожня */
  bool takePulse(EncoderPulse& pulse);

  /** Відліки АЦП (0..4095) датчика дотику та напруги батареї */
  uint16_t readTouch() const;
  uint16_t readBattery() const;

 private:
  static void onEncoderTurn(void* queue);

  QueueHandle_t pulses_ = nullptr;
};

}  // namespace iot
