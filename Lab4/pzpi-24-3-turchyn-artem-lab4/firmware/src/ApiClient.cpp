#include "ApiClient.h"

#include <ArduinoJson.h>
#include <HTTPClient.h>
#include <WiFiClient.h>
#include <WiFiClientSecure.h>

#include <cstring>

#include "ConfigParameters.h"
#include "RequestSigner.h"
#include "TextLayout.h"
#include "UtcTime.h"

namespace iot {

namespace {

ConfirmationMode parseMode(const char* mode) {
  if (std::strcmp(mode, "HOLD_AND_PHONE") == 0) {
    return ConfirmationMode::HOLD_AND_PHONE;
  }
  return std::strcmp(mode, "AUTO") == 0 ? ConfirmationMode::AUTO
                                        : ConfirmationMode::TAP;
}

/** Зіставляє стан команди на сервері з підсумком для користувача */
ResultKind parseOutcome(const char* status) {
  if (std::strcmp(status, "CANCELLED") == 0) {
    return ResultKind::CANCELLED;
  }
  if (std::strcmp(status, "EXPIRED") == 0) {
    return ResultKind::EXPIRED;
  }
  return std::strcmp(status, "FAILED") == 0 ? ResultKind::ERROR
                                            : ResultKind::CONFIRMED;
}

/** Складає значення параметрів команди в один рядок: «SKU-778, 12 шт» */
void describeParameters(JsonArrayConst items, Language language, char* out,
                        size_t size) {
  String text;
  for (JsonObjectConst item : items) {
    if (text.length() > 0) {
      text += ", ";
    }
    text += item["value"] | "";
    const char* unit = unitLabel(item["unit"] | "", language);
    if (unit[0] != '\0') {
      text += ' ';
      text += unit;
    }
  }
  copyText(out, size, text.c_str());
}

}  // namespace

void ApiClient::execute(const NetworkJob& job, NetworkResult& result) {
  result.type = job.type;
  switch (job.type) {
    case JobType::SYNC_CLOCK:
      parseClock(request(job, "GET", "/api/health", "", result), result);
      break;
    case JobType::FETCH_STATE:
      parseState(job, request(job, "GET", "/api/device/state", "", result),
                 result);
      break;
    case JobType::SEND_EVENTS:
      parseEvents(request(job, "POST", "/api/device/events/batch",
                          buildEvents(job), result),
                  result);
      result.sentEvents = job.eventCount;
      break;
    case JobType::SEND_TELEMETRY:
      request(job, "POST", "/api/device/telemetry", buildTelemetry(job), result);
      break;
    case JobType::RUN_QUICK_ACTION:
      parseQuickAction(request(job, "POST", "/api/device/quick-actions",
                               buildQuickAction(job), result),
                       result);
      break;
  }
}

String ApiClient::request(const NetworkJob& job, const char* method,
                          const char* path, const String& body,
                          NetworkResult& result) {
  String url(job.config.serverUrl);
  while (url.endsWith("/")) {
    url.remove(url.length() - 1);
  }
  url += path;

  WiFiClient plainClient;
  WiFiClientSecure secureClient;
  HTTPClient http;
  if (url.startsWith("https://")) {
    // Справжність запитів захищає підпис, тому сертифікат не перевіряється
    secureClient.setInsecure();
    http.begin(secureClient, url);
  } else {
    http.begin(plainClient, url);
  }
  http.setReuse(false);
  http.setConnectTimeout(job.timeoutMs);
  http.setTimeout(job.timeoutMs);
  http.addHeader("Content-Type", "application/json");
  http.addHeader("Accept-Language",
                 job.config.language == Language::UK ? "uk" : "en");

  // Час сервера запитується без підпису: без нього ще немає часової мітки
  if (job.type != JobType::SYNC_CLOCK) {
    const uint64_t epochSec = (job.bootEpochMs + millis()) / 1000u;
    const SignedHeaders headers =
        RequestSigner::sign(job.config.serialNumber, job.config.deviceKey,
                            method, path, body, epochSec, job.nonce);
    http.addHeader("X-Device-Serial", headers.serial);
    http.addHeader("X-Device-Timestamp", headers.timestamp);
    http.addHeader("X-Device-Nonce", headers.nonce);
    http.addHeader("X-Device-Signature", headers.signature);
  }

  const uint32_t startedAtMs = millis();
  result.httpStatus = http.sendRequest(method, body);
  const String response = result.httpStatus > 0 ? http.getString() : String();
  result.receivedAtMs = millis();
  result.rttMs = result.receivedAtMs - startedAtMs;
  result.isOk = result.httpStatus >= 200 && result.httpStatus < 300;
  if (!result.isOk) {
    result.error = result.httpStatus > 0
                       ? "HTTP " + String(result.httpStatus)
                       : HTTPClient::errorToString(result.httpStatus);
  }
  http.end();
  return response;
}

void ApiClient::parseClock(const String& body, NetworkResult& result) {
  JsonDocument doc;
  if (!result.isOk || deserializeJson(doc, body)) {
    result.isOk = false;
    return;
  }
  result.serverTimeMs = parseIso8601Utc(doc["time"] | "");
  result.isOk = result.serverTimeMs > 0;
}

void ApiClient::parseState(const NetworkJob& job, const String& body,
                           NetworkResult& result) {
  if (!result.isOk) {
    return;
  }
  JsonDocument doc;
  if (deserializeJson(doc, body)) {
    result.isOk = false;
    result.error = "некоректна відповідь JSON";
    return;
  }
  result.serverTimeMs = parseIso8601Utc(doc["serverTime"] | "");
  ServerState& state = result.state;

  const JsonObjectConst pending = doc["pendingCommand"];
  if (!pending.isNull()) {
    PendingCommand& command = state.pending;
    command.active = true;
    command.id = pending["id"];
    copyText(command.nameUk, pending["nameUk"] | "");
    copyText(command.nameEn, pending["nameEn"] | "");
    describeParameters(pending["parameters"], job.config.language,
                       command.parameters, sizeof(command.parameters));
    command.mode = parseMode(pending["confirmationMode"] | "TAP");
    command.riskScore = pending["riskScore"];
    command.deviceConfirmed = pending["deviceConfirmed"];
    command.remainingSec = pending["remainingSec"];
  }

  const JsonObjectConst last = doc["lastCommand"];
  if (!last.isNull()) {
    state.hasResolved = true;
    state.resolved.id = last["id"];
    state.resolved.outcome = parseOutcome(last["status"] | "");
    copyText(state.resolved.nameUk, last["nameUk"] | "");
    copyText(state.resolved.nameEn, last["nameEn"] | "");
  }

  for (JsonObjectConst item : doc["quickActions"].as<JsonArrayConst>()) {
    if (state.quickActionCount == QuickActionMenu::kMaxActions) {
      break;
    }
    const JsonObjectConst parameter = item["parameter"];
    QuickAction& action = state.quickActions[state.quickActionCount++];
    action.id = item["id"];
    copyText(action.nameUk, item["nameUk"] | "");
    copyText(action.nameEn, item["nameEn"] | "");
    copyText(action.parameterUk, parameter["nameUk"] | "");
    copyText(action.parameterEn, parameter["nameEn"] | "");
    copyText(action.unit, parameter["unit"] | "");
    action.minValue = parameter["min"];
    action.maxValue = parameter["max"];
    action.step = parameter["step"] | 1.0f;
    action.defaultValue = parameter["defaultValue"];
  }

  const JsonObjectConst remote = doc["config"];
  state.configVersion = doc["configVersion"];
  state.config = job.config;
  state.config.holdMs = remote["holdMs"] | job.config.holdMs;
  state.config.confirmationTtlSec =
      remote["ttlSeconds"] | job.config.confirmationTtlSec;
  state.config.pollActiveMs = remote["pollActiveMs"] | job.config.pollActiveMs;
  state.config.pollIdleMs = remote["pollIdleMs"] | job.config.pollIdleMs;
  state.config.sleepTimeoutSec =
      remote["sleepTimeoutSec"] | job.config.sleepTimeoutSec;
  state.config.touchZThreshold =
      remote["touchZThreshold"] | job.config.touchZThreshold;
  state.config.touchHysteresis =
      remote["touchHysteresis"] | job.config.touchHysteresis;
  state.config.encoderStep = remote["encoderStep"] | job.config.encoderStep;
  state.config.ledBrightness =
      remote["ledBrightness"] | job.config.ledBrightness;
  clampParameters(state.config);
}

void ApiClient::parseEvents(const String& body, NetworkResult& result) {
  JsonDocument doc;
  if (!result.isOk || deserializeJson(doc, body)) {
    return;
  }
  result.duplicates = doc["duplicates"];
  result.confirmations = doc["confirmations"];
}

void ApiClient::parseQuickAction(const String& body, NetworkResult& result) {
  JsonDocument doc;
  if (!result.isOk || deserializeJson(doc, body)) {
    return;
  }
  result.commandId = doc["commandId"];
}

String ApiClient::buildEvents(const NetworkJob& job) {
  JsonDocument doc;
  JsonArray items = doc["events"].to<JsonArray>();
  for (size_t i = 0; i < job.eventCount; ++i) {
    const DeviceEvent& event = job.events[i];
    char occurredAt[32];
    formatIso8601Utc(event.occurredAtMs, occurredAt, sizeof(occurredAt));

    JsonObject item = items.add<JsonObject>();
    item["eventUid"] = event.eventUid;
    item["seq"] = event.seq;
    item["type"] = eventTypeName(event.type);
    item["occurredAt"] = occurredAt;
    if (event.hasValue) {
      item["value"] = event.value;
    }
    if (event.hasCommandId) {
      item["commandId"] = event.commandId;
    }
  }
  String body;
  serializeJson(doc, body);
  return body;
}

String ApiClient::buildTelemetry(const NetworkJob& job) {
  const TelemetryPayload& payload = job.telemetry;
  JsonDocument doc;
  doc["batteryPct"] = payload.batteryPct;
  doc["batteryVoltageMv"] = payload.batteryVoltageMv;
  doc["rssiDbm"] = payload.rssiDbm;
  doc["rssiQuality"] = payload.rssiQuality;
  doc["firmwareVersion"] = FIRMWARE_VERSION;
  doc["uptimeSec"] = payload.uptimeSec;
  doc["freeHeapBytes"] = payload.freeHeapBytes;
  doc["bufferedEvents"] = payload.bufferedEvents;
  doc["fsmState"] = payload.stateName;
  doc["touchBaseline"] = payload.touchBaseline;
  doc["srttMs"] = payload.srttMs;
  String body;
  serializeJson(doc, body);
  return body;
}

String ApiClient::buildQuickAction(const NetworkJob& job) {
  JsonDocument doc;
  doc["actionId"] = job.quickAction.actionId;
  // Одна цифра після коми відповідає найменшому кроку енкодера
  doc["value"] = serialized(String(job.quickAction.value, 1));
  doc["idempotencyKey"] = job.quickAction.idempotencyKey;
  String body;
  serializeJson(doc, body);
  return body;
}

}  // namespace iot
