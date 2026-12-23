#include "InputPanel.h"

#include "Pins.h"

namespace iot {

namespace {
constexpr UBaseType_t kPulseQueueLength = 32;
}  // namespace

void IRAM_ATTR InputPanel::onEncoderTurn(void* queue) {
  const bool isClockwise = digitalRead(pins::kEncoderDt) == HIGH;
  const EncoderPulse pulse{static_cast<int8_t>(isClockwise ? 1 : -1), millis()};
  xQueueSendFromISR(static_cast<QueueHandle_t>(queue), &pulse, nullptr);
}

void InputPanel::begin() {
  pinMode(pins::kActionButton, INPUT_PULLUP);
  pinMode(pins::kEncoderClk, INPUT_PULLUP);
  pinMode(pins::kEncoderDt, INPUT_PULLUP);
  pinMode(pins::kEncoderSw, INPUT_PULLUP);
  analogReadResolution(12);

  // Переривання не пропускає клацань, навіть коли програма оновлює дисплей
  pulses_ = xQueueCreate(kPulseQueueLength, sizeof(EncoderPulse));
  attachInterruptArg(digitalPinToInterrupt(pins::kEncoderClk), onEncoderTurn,
                     pulses_, FALLING);
}

bool InputPanel::isActionPressed() const {
  return digitalRead(pins::kActionButton) == LOW;
}

bool InputPanel::isKnobPressed() const {
  return digitalRead(pins::kEncoderSw) == LOW;
}

bool InputPanel::takePulse(EncoderPulse& pulse) {
  return xQueueReceive(pulses_, &pulse, 0) == pdTRUE;
}

uint16_t InputPanel::readTouch() const {
  return analogRead(pins::kTouchSensor);
}

uint16_t InputPanel::readBattery() const { return analogRead(pins::kBattery); }

}  // namespace iot
