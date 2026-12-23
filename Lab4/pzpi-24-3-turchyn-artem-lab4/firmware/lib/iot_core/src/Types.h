#pragma once

#include <cstddef>
#include <cstdint>

namespace iot {

/** Стани скінченного автомата апаратного помічника (FE-13) */
enum class DeviceState : uint8_t {
  IDLE,
  RECORDING,
  AWAITING_CONFIRMATION,
  EXECUTING,
  RESULT
};

/** Типи подій пристрою, які приймає сервер */
enum class EventType : uint8_t {
  BUTTON_SHORT,
  BUTTON_DOUBLE,
  BUTTON_LONG,
  TOUCH_TAP,
  TOUCH_HOLD,
  ENCODER_TURN
};

/** Режим підтвердження, який сервер визначає за оцінкою ризику команди */
enum class ConfirmationMode : uint8_t { AUTO, TAP, HOLD_AND_PHONE };

/** Підсумок команди, який показує стан RESULT (FE-14) */
enum class ResultKind : uint8_t { CONFIRMED, CANCELLED, EXPIRED, ERROR };

/** Мова написів на дисплеї */
enum class Language : uint8_t { UK, EN };

/** Назва стану автомата для телеметрії та консолі */
const char* deviceStateName(DeviceState state);

/** Код типу події для запиту до сервера */
const char* eventTypeName(EventType type);

/** Код режиму підтвердження для консолі */
const char* confirmationModeName(ConfirmationMode mode);

/**
 * Подія пристрою фіксованого розміру, придатна для зберігання в NVS. Доки
 * годинник не синхронізовано із сервером, occurredAtMs містить час від
 * увімкнення пристрою, а isClockSynced дорівнює false.
 */
struct DeviceEvent {
  char eventUid[56];
  uint32_t seq;
  EventType type;
  bool hasValue;
  bool hasCommandId;
  bool isClockSynced;
  int32_t value;
  int32_t commandId;
  uint64_t occurredAtMs;
};

/** Команда, що очікує фізичного підтвердження на пристрої */
struct PendingCommand {
  bool active;
  int32_t id;
  char nameUk[132];
  char nameEn[132];
  char parameters[96];
  ConfirmationMode mode;
  float riskScore;
  bool deviceConfirmed;
  uint32_t remainingSec;
  uint32_t receivedAtMs;
};

/** Остання завершена команда користувача та її справжній підсумок */
struct ResolvedCommand {
  int32_t id;
  ResultKind outcome;
  char nameUk[132];
  char nameEn[132];
};

/** Швидка дія з одним числовим параметром, який змінює енкодер */
struct QuickAction {
  int32_t id;
  char nameUk[132];
  char nameEn[132];
  char parameterUk[64];
  char parameterEn[64];
  char unit[8];
  float minValue;
  float maxValue;
  float step;
  float defaultValue;
};

/**
 * Налаштування пристрою, які зберігаються в NVS, змінюються через консоль і
 * оновлюються із сервера (FE-18)
 */
struct DeviceConfig {
  char wifiSsid[33];
  char wifiPassword[65];
  char serverUrl[129];
  char serialNumber[33];
  char deviceKey[65];

  float touchZThreshold;
  float touchHysteresis;
  uint32_t holdMs;

  uint32_t encoderStep;
  float encoderAccelGain;
  uint32_t ledBrightness;

  uint32_t recordingTimeoutMs;
  uint32_t confirmationTtlSec;
  uint32_t pollActiveMs;
  uint32_t pollIdleMs;
  uint32_t sleepTimeoutSec;

  /** Версія застосованих налаштувань сервера (0 — стандартні) */
  uint64_t serverConfigVersion;
  Language language;

  /** Заповнює структуру заводськими значеннями */
  void setDefaults();
};

}  // namespace iot
