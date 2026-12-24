/**
 * Апаратний помічник Allowed Actions (ESP32).
 *
 * Приймає дії користувача (кнопка, енкодер, датчик дотику), передає їх
 * серверу та показує стан команди на дисплеї й світлодіодах.
 */
#include <Arduino.h>

#include "HelperApp.h"

namespace {

iot::HelperApp helper;

}  // namespace

/** Виконується один раз після ввімкнення живлення */
void setup() {
  helper.begin();

  // Сторожовий таймер перезапустить пристрій, якщо основний цикл зависне
  enableLoopWDT();
}

/** Повторюється, доки пристрій увімкнено */
void loop() {
  const uint32_t nowMs = millis();

  helper.readConsole(nowMs);         // 1. Команди налаштування з консолі
  helper.readInputs(nowMs);          // 2. Кнопка, енкодер і датчик дотику
  helper.updateState(nowMs);         // 3. Тайм-аути скінченного автомата
  helper.measureTelemetry(nowMs);    // 4. Заряд батареї та сигнал Wi-Fi
  helper.exchangeWithServer(nowMs);  // 5. Обмін даними із сервером
  helper.showState(nowMs);           // 6. Дисплей і світлодіоди

  delay(2);
}
