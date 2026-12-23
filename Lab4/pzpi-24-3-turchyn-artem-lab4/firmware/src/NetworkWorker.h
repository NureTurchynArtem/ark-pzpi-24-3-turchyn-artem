#pragma once

#include <Arduino.h>

#include <memory>

#include "ApiClient.h"

namespace iot {

/**
 * Керує підключенням Wi-Fi та виконує запити до сервера в окремій задачі
 * FreeRTOS. Поки запит триває, основний цикл далі обслуговує кнопки, датчик
 * і дисплей. Задачі обмінюються лише копіями даних через черги.
 */
class NetworkWorker {
 public:
  /** Створює черги та мережеву задачу */
  void begin();

  /** Починає підключення до Wi-Fi, не чекаючи на результат */
  void connect(const DeviceConfig& config);

  /** Повторює підключення, якщо зв'язок втрачено */
  void maintain(const DeviceConfig& config, uint32_t nowMs);

  /** Імітує відсутність зв'язку для перевірки автономної роботи */
  void setOffline(bool isOffline) { isOffline_ = isOffline; }

  bool isOffline() const { return isOffline_; }
  bool isOnline() const;

  /** Чи виконується зараз запит (одночасно виконується лише один) */
  bool isBusy() const { return isBusy_; }

  /** Передає завдання мережевій задачі */
  void submit(std::unique_ptr<NetworkJob> job);

  /** Забирає готовий результат або повертає nullptr */
  std::unique_ptr<NetworkResult> takeResult();

 private:
  static void runTask(void* self);

  ApiClient api_;
  QueueHandle_t jobs_ = nullptr;
  QueueHandle_t results_ = nullptr;
  bool isBusy_ = false;
  bool isOffline_ = false;
  uint32_t lastConnectAtMs_ = 0;
};

}  // namespace iot
