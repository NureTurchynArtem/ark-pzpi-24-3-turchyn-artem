#pragma once

#include <Arduino.h>
#include <HTTPClient.h>
#include <WiFiClient.h>
#include <WiFiClientSecure.h>

#include <cstddef>
#include <cstdint>

#include "QuickActionMenu.h"
#include "Types.h"

namespace iot {

/** Види запитів до сервера */
enum class JobType : uint8_t {
  SYNC_CLOCK,
  FETCH_STATE,
  SEND_EVENTS,
  SEND_TELEMETRY,
  RUN_QUICK_ACTION
};

/** Показники пристрою для сервера */
struct TelemetryPayload {
  float batteryPct;
  uint16_t batteryVoltageMv;
  float rssiDbm;
  uint8_t rssiQuality;
  uint32_t uptimeSec;
  uint32_t freeHeapBytes;
  uint32_t bufferedEvents;
  const char* stateName;
  float touchBaseline;
  float srttMs;
};

/** Швидка дія, яку треба запустити на сервері */
struct QuickActionRequest {
  int32_t actionId;
  float value;
  char idempotencyKey[64];
};

/** Завдання для мережевої задачі: повна копія потрібних даних */
struct NetworkJob {
  static constexpr size_t kMaxEvents = 12;

  JobType type;
  DeviceConfig config;
  /** Момент увімкнення пристрою (мс UNIX) для часової мітки підпису */
  uint64_t bootEpochMs;
  uint64_t nonce;
  uint32_t timeoutMs;

  DeviceEvent events[kMaxEvents];
  size_t eventCount;
  TelemetryPayload telemetry;
  QuickActionRequest quickAction;
};

/** Стан, який пристрій отримує від сервера */
struct ServerState {
  PendingCommand pending;
  bool hasResolved;
  ResolvedCommand resolved;
  QuickAction quickActions[QuickActionMenu::kMaxActions];
  size_t quickActionCount;
  uint64_t configVersion;
  DeviceConfig config;
};

/** Результат запиту до сервера */
struct NetworkResult {
  JobType type;
  bool isOk;
  int httpStatus;
  uint32_t rttMs;
  uint32_t receivedAtMs;
  String error;

  uint64_t serverTimeMs;
  ServerState state;
  size_t sentEvents;
  uint32_t duplicates;
  uint32_t confirmations;
  int32_t commandId;
};

/**
 * Обмінюється даними із сервером через REST API (FE-16). Кожен запит, крім
 * запиту часу, підписано HMAC-SHA256. З'єднання HTTPS лишається відкритим між
 * запитами, бо встановлення нового займає більше часу, ніж сам запит.
 */
class ApiClient {
 public:
  ApiClient();

  /** Виконує завдання та розбирає відповідь у result */
  void execute(const NetworkJob& job, NetworkResult& result);

 private:
  /** Надсилає запит і повертає тіло відповіді */
  String request(const NetworkJob& job, const char* method, const char* path,
                 const String& body, NetworkResult& result);

  /** Готує HTTP-клієнт; після зміни адреси сервера закриває з'єднання */
  void openConnection(const String& serverUrl, const char* path);

  /** Пояснює, чому запит не виконано */
  String describeError(int httpStatus);

  void parseClock(const String& body, NetworkResult& result);
  void parseState(const NetworkJob& job, const String& body,
                  NetworkResult& result);
  void parseEvents(const String& body, NetworkResult& result);
  void parseQuickAction(const String& body, NetworkResult& result);

  static String buildEvents(const NetworkJob& job);
  static String buildTelemetry(const NetworkJob& job);
  static String buildQuickAction(const NetworkJob& job);

  WiFiClient plainClient_;
  WiFiClientSecure secureClient_;
  HTTPClient http_;
  String serverUrl_;
};

}  // namespace iot
