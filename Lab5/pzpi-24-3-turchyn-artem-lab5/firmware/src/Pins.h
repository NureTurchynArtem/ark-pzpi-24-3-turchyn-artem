#pragma once

#include <cstdint>

/** Виводи ESP32, до яких під'єднано компоненти схеми diagram.json */
namespace iot::pins {

constexpr uint8_t kActionButton = 18;  // Кнопка ACTION
constexpr uint8_t kTouchSensor = 35;   // Сигнал датчика дотику (АЦП)
constexpr uint8_t kBattery = 34;       // Напруга батареї (АЦП)

constexpr uint8_t kEncoderClk = 25;  // Енкодер: імпульси обертання
constexpr uint8_t kEncoderDt = 26;   // Енкодер: напрямок обертання
constexpr uint8_t kEncoderSw = 27;   // Енкодер: натискання на вісь

constexpr uint8_t kLed = 16;     // Світлодіоди WS2812 (NeoPixel)
constexpr uint8_t kI2cSda = 21;  // Дисплей SSD1306, лінія даних
constexpr uint8_t kI2cScl = 22;  // Дисплей SSD1306, лінія тактування

}  // namespace iot::pins
