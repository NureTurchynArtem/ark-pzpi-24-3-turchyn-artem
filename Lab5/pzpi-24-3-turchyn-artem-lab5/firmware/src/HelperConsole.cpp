#include <WiFi.h>

#include "ConfigParameters.h"
#include "HelperApp.h"
#include "TextLayout.h"

namespace iot {

namespace {
constexpr uint32_t kMinSimulatedTouchMs = 50;
constexpr uint32_t kMaxSimulatedTouchMs = 10000;
}  // namespace

void HelperApp::readConsole(uint32_t nowMs) {
  ConsoleCommand command;
  if (console_.poll(command)) {
    lastActivityMs_ = nowMs;
    execute(command, nowMs);
  }
}

void HelperApp::execute(const ConsoleCommand& command, uint32_t nowMs) {
  switch (command.action) {
    case ConsoleAction::HELP:
      console_.printHelp();
      break;
    case ConsoleAction::STATUS:
      printStatus();
      break;
    case ConsoleAction::SHOW_CONFIG:
      printConfig();
      break;
    case ConsoleAction::SET:
      changeParameter(command.first, command.second);
      break;
    case ConsoleAction::WIFI:
      if (command.first.length() == 0 ||
          command.first.length() >= sizeof(config_.wifiSsid) ||
          command.second.length() >= sizeof(config_.wifiPassword)) {
        console_.log("[ПОМИЛКА] Формат: wifi <мережа> [пароль]");
        break;
      }
      copyText(config_.wifiSsid, command.first.c_str());
      copyText(config_.wifiPassword, command.second.c_str());
      store_.saveConfig(config_);
      network_.connect(config_);
      console_.log("[МЕРЕЖА] Підключення до Wi-Fi «%s»", config_.wifiSsid);
      break;
    case ConsoleAction::OFFLINE:
      if (command.first != "on" && command.first != "off") {
        console_.log("[ПОМИЛКА] Формат: offline on|off");
        break;
      }
      network_.setOffline(command.first == "on");
      break;
    case ConsoleAction::CALIBRATE:
      touch_.resetCalibration();
      break;
    case ConsoleAction::TELEMETRY:
      isTelemetryRequested_ = true;
      break;
    case ConsoleAction::SIMULATE_TOUCH: {
      const uint32_t durationMs = command.first.toInt();
      if (durationMs < kMinSimulatedTouchMs ||
          durationMs > kMaxSimulatedTouchMs) {
        console_.log("[ПОМИЛКА] Вкажіть тривалість від 50 до 10000 мс");
        break;
      }
      handleTouch(durationMs >= config_.holdMs ? TouchGesture::HOLD
                                               : TouchGesture::TAP,
                  durationMs, nowMs);
      break;
    }
    case ConsoleAction::REBOOT:
      console_.log("[СТАН] Перезавантаження");
      delay(100);
      ESP.restart();
      break;
    case ConsoleAction::FACTORY_RESET:
      store_.factoryReset(config_);
      buffer_.clear();
      applyConfig();
      isSyncRequested_ = true;
      console_.log("[NVS] Повернуто заводські налаштування");
      break;
    case ConsoleAction::UNKNOWN:
      console_.log("[ПОМИЛКА] Невідома команда, введіть help");
      break;
  }
}

void HelperApp::changeParameter(const String& key, const String& value) {
  if (key.length() == 0 || value.length() == 0) {
    console_.log("[ПОМИЛКА] Формат: set <параметр> <значення>");
    return;
  }
  const NumericParameter* parameter = findNumericParameter(key.c_str());
  switch (setParameter(config_, key.c_str(), value.c_str())) {
    case SetStatus::OK:
      clampParameters(config_);
      store_.saveConfig(config_);
      applyConfig();
      isSyncRequested_ = true;
      console_.log("[НАЛАШТУВАННЯ] %s = %s, збережено в NVS", key.c_str(),
                   key == "key" ? "***" : value.c_str());
      break;
    case SetStatus::UNKNOWN_KEY:
      console_.log("[ПОМИЛКА] Немає параметра «%s», перелік — config",
                   key.c_str());
      break;
    case SetStatus::NOT_A_NUMBER:
      console_.log("[ПОМИЛКА] %s: потрібне число", key.c_str());
      break;
    case SetStatus::OUT_OF_RANGE:
      console_.log("[ПОМИЛКА] %s: допустимо від %g до %g", key.c_str(),
                   parameter->min, parameter->max);
      break;
    case SetStatus::INVALID_TEXT:
      console_.log("[ПОМИЛКА] %s: некоректне значення", key.c_str());
      break;
  }
}

void HelperApp::printStatus() {
  const TelemetrySnapshot snapshot = telemetry_.snapshot();
  console_.log("Стан:      %s, зв'язок %s, у буфері подій: %u",
               deviceStateName(fsm_.state()),
               network_.isOnline() ? "є" : "відсутній",
               static_cast<unsigned>(buffer_.size()));
  console_.log("Датчик:    база %.1f, шум σ %.1f, z %.1f (поріг %.1f)",
               touch_.baseline(), touch_.stdDev(), touch_.lastZScore(),
               config_.touchZThreshold);
  console_.log("Батарея:   %u мВ -> %.1f %%", snapshot.batteryVoltageMv,
               snapshot.batteryPct);
  console_.log("Wi-Fi:     %.1f дБм -> %u %%", snapshot.rssiDbm,
               snapshot.rssiQuality);
  console_.log("Сервер:    SRTT %.0f мс, RTTVAR %.0f мс, тайм-аут %u мс",
               transport_.srttMs(), transport_.rttVarMs(),
               static_cast<unsigned>(transport_.rtoMs()));
}

void HelperApp::printConfig() {
  console_.log("server = %s", config_.serverUrl);
  console_.log("wifi = %s, serial = %s, key = %.8s***, lang = %s",
               config_.wifiSsid, config_.serialNumber, config_.deviceKey,
               config_.language == Language::UK ? "uk" : "en");
  for (size_t i = 0; i < kNumericParameterCount; ++i) {
    const NumericParameter& parameter = kNumericParameters[i];
    console_.log("%-12s = %-8g (від %g до %g)", parameter.key,
                 readParameter(config_, parameter), parameter.min,
                 parameter.max);
  }
}

}  // namespace iot
