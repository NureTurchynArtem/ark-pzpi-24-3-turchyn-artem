#include "AssistantFsm.h"

namespace iot {

void AssistantFsm::configure(uint32_t recordingTimeoutMs) {
  recordingTimeoutMs_ = recordingTimeoutMs;
}

void AssistantFsm::enter(DeviceState state, uint32_t nowMs) {
  state_ = state;
  enteredAtMs_ = nowMs;
}

bool AssistantFsm::startRecording(uint32_t nowMs) {
  if (state_ == DeviceState::AWAITING_CONFIRMATION ||
      state_ == DeviceState::EXECUTING) {
    return false;
  }
  enter(DeviceState::RECORDING, nowMs);
  return true;
}

void AssistantFsm::awaitConfirmation(const PendingCommand& command,
                                     uint32_t nowMs) {
  pending_ = command;
  pending_.active = true;
  pending_.receivedAtMs = nowMs;
  enter(DeviceState::AWAITING_CONFIRMATION, nowMs);
}

void AssistantFsm::startExecuting(uint32_t nowMs) {
  enter(DeviceState::EXECUTING, nowMs);
}

void AssistantFsm::showResult(ResultKind kind, uint32_t nowMs) {
  resultKind_ = kind;
  pending_.active = false;
  enter(DeviceState::RESULT, nowMs);
}

void AssistantFsm::reset(uint32_t nowMs) {
  pending_.active = false;
  enter(DeviceState::IDLE, nowMs);
}

bool AssistantFsm::tick(uint32_t nowMs) {
  const uint32_t elapsedMs = nowMs - enteredAtMs_;
  switch (state_) {
    case DeviceState::RECORDING:
      if (elapsedMs >= recordingTimeoutMs_) {
        showResult(ResultKind::ERROR, nowMs);
        return true;
      }
      return false;
    case DeviceState::AWAITING_CONFIRMATION:
      if (remainingConfirmationSec(nowMs) == 0) {
        showResult(ResultKind::EXPIRED, nowMs);
        return true;
      }
      return false;
    case DeviceState::EXECUTING:
      if (elapsedMs >= kExecutingTimeoutMs) {
        showResult(ResultKind::ERROR, nowMs);
        return true;
      }
      return false;
    case DeviceState::RESULT:
      if (elapsedMs >= kResultDisplayMs) {
        reset(nowMs);
        return true;
      }
      return false;
    case DeviceState::IDLE:
      return false;
  }
  return false;
}

uint32_t AssistantFsm::remainingConfirmationSec(uint32_t nowMs) const {
  const uint32_t elapsedSec = (nowMs - pending_.receivedAtMs) / 1000u;
  return elapsedSec < pending_.remainingSec
             ? pending_.remainingSec - elapsedSec
             : 0;
}

uint32_t AssistantFsm::remainingRecordingMs(uint32_t nowMs) const {
  const uint32_t elapsedMs = nowMs - enteredAtMs_;
  return elapsedMs < recordingTimeoutMs_ ? recordingTimeoutMs_ - elapsedMs : 0;
}

LedIndication AssistantFsm::indication(uint32_t nowMs, bool isOnline) const {
  switch (state_) {
    case DeviceState::IDLE:
      if (!isOnline) {
        return {140, 0, 180, 1600};  // Немає зв'язку: фіолетовий, блимає
      }
      return {0, 170, 200, 0};  // Готовий: бірюзовий
    case DeviceState::RECORDING:
      return {0, 60, 255, 500};  // Запис запиту: синій, блимає
    case DeviceState::AWAITING_CONFIRMATION: {
      if (pending_.deviceConfirmed) {
        return {0, 180, 255, 600};  // Чекає на телефон: блакитний
      }
      // Блимання пришвидшується, коли час підтвердження закінчується
      const uint32_t leftSec = remainingConfirmationSec(nowMs);
      const uint16_t period = leftSec <= 10 ? 200 : (leftSec <= 25 ? 450 : 900);
      return pending_.mode == ConfirmationMode::HOLD_AND_PHONE
                 ? LedIndication{255, 70, 0, period}    // Утримання: оранжевий
                 : LedIndication{255, 190, 0, period};  // Дотик: жовтий
    }
    case DeviceState::EXECUTING:
      return {200, 200, 255, 250};  // Обмін із сервером: білий, блимає
    case DeviceState::RESULT:
      switch (resultKind_) {
        case ResultKind::CONFIRMED:
          return {0, 230, 40, 0};  // Підтверджено: зелений
        case ResultKind::CANCELLED:
          return {255, 0, 0, 0};  // Скасовано: червоний
        case ResultKind::EXPIRED:
        case ResultKind::ERROR:
          return {255, 0, 0, 300};  // Час минув або помилка: червоний, блимає
      }
  }
  return {0, 0, 0, 0};
}

}  // namespace iot
