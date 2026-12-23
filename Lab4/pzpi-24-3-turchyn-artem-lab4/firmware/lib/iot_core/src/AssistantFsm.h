#pragma once

#include <cstdint>

#include "Types.h"

namespace iot {

/** Колір і період блимання світлодіода (0 — постійне світіння) */
struct LedIndication {
  uint8_t r;
  uint8_t g;
  uint8_t b;
  uint16_t blinkPeriodMs;
};

/**
 * Скінченний автомат апаратного помічника (FE-13): очікування, запис запиту,
 * підтвердження, виконання та результат. Також визначає світлодіодну
 * індикацію кожного стану (FE-14).
 */
class AssistantFsm {
 public:
  /** Встановлює тривалість очікування запиту */
  void configure(uint32_t recordingTimeoutMs);

  /** Починає запис запиту; можливо лише зі станів IDLE та RESULT */
  bool startRecording(uint32_t nowMs);

  /** Показує команду, яку треба підтвердити на пристрої */
  void awaitConfirmation(const PendingCommand& command, uint32_t nowMs);

  /** Чекає на відповідь сервера після дії користувача */
  void startExecuting(uint32_t nowMs);

  /** Показує підсумок; після паузи автомат повернеться в IDLE */
  void showResult(ResultKind kind, uint32_t nowMs);

  /** Повертається в стан очікування */
  void reset(uint32_t nowMs);

  /**
   * Перевіряє тайм-аути станів; повертає true, якщо стан змінився
   * автоматично
   */
  bool tick(uint32_t nowMs);

  /** Скільки секунд залишилося на підтвердження команди */
  uint32_t remainingConfirmationSec(uint32_t nowMs) const;

  /** Скільки мілісекунд залишилося до кінця запису запиту */
  uint32_t remainingRecordingMs(uint32_t nowMs) const;

  /** Визначає колір і період блимання світлодіода */
  LedIndication indication(uint32_t nowMs, bool isOnline) const;

  DeviceState state() const { return state_; }
  ResultKind resultKind() const { return resultKind_; }
  const PendingCommand& pendingCommand() const { return pending_; }

 private:
  static constexpr uint32_t kExecutingTimeoutMs = 10000;
  static constexpr uint32_t kResultDisplayMs = 4000;

  void enter(DeviceState state, uint32_t nowMs);

  uint32_t recordingTimeoutMs_ = 45000;
  DeviceState state_ = DeviceState::IDLE;
  ResultKind resultKind_ = ResultKind::CONFIRMED;
  uint32_t enteredAtMs_ = 0;
  PendingCommand pending_ = {};
};

}  // namespace iot
