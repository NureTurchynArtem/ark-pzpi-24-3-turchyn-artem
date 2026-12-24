#include "Types.h"

#include <cstring>

#include "TextLayout.h"

// Адресу сервера й ключ пристрою задає конфігурація складання platformio.ini
#ifndef DEFAULT_SERVER_URL
#define DEFAULT_SERVER_URL "http://host.wokwi.internal:3000"
#endif
#ifndef DEFAULT_DEVICE_KEY
#define DEFAULT_DEVICE_KEY "dk_demo_hb0001_0000000000000000000000000000000000"
#endif

namespace iot {

const char* deviceStateName(DeviceState state) {
  switch (state) {
    case DeviceState::IDLE:
      return "IDLE";
    case DeviceState::RECORDING:
      return "RECORDING";
    case DeviceState::AWAITING_CONFIRMATION:
      return "AWAITING_CONFIRMATION";
    case DeviceState::EXECUTING:
      return "EXECUTING";
    case DeviceState::RESULT:
      return "RESULT";
  }
  return "UNKNOWN";
}

const char* eventTypeName(EventType type) {
  switch (type) {
    case EventType::BUTTON_SHORT:
      return "BUTTON_SHORT";
    case EventType::BUTTON_DOUBLE:
      return "BUTTON_DOUBLE";
    case EventType::BUTTON_LONG:
      return "BUTTON_LONG";
    case EventType::TOUCH_TAP:
      return "TOUCH_TAP";
    case EventType::TOUCH_HOLD:
      return "TOUCH_HOLD";
    case EventType::ENCODER_TURN:
      return "ENCODER_TURN";
  }
  return "UNKNOWN";
}

const char* confirmationModeName(ConfirmationMode mode) {
  switch (mode) {
    case ConfirmationMode::AUTO:
      return "AUTO";
    case ConfirmationMode::TAP:
      return "TAP";
    case ConfirmationMode::HOLD_AND_PHONE:
      return "HOLD_AND_PHONE";
  }
  return "UNKNOWN";
}

void DeviceConfig::setDefaults() {
  // Обнулення байтів вирівнювання робить контрольну суму CRC-32 однозначною
  std::memset(static_cast<void*>(this), 0, sizeof(DeviceConfig));
  copyText(wifiSsid, "Wokwi-GUEST");
  copyText(serverUrl, DEFAULT_SERVER_URL);
  copyText(serialNumber, "HB-0001");
  copyText(deviceKey, DEFAULT_DEVICE_KEY);

  touchZThreshold = 4.5f;
  touchHysteresis = 0.6f;
  holdMs = 1500;

  encoderStep = 1;
  encoderAccelGain = 1.5f;
  ledBrightness = 180;

  recordingTimeoutMs = 45000;
  confirmationTtlSec = 60;
  pollActiveMs = 1000;
  pollIdleMs = 8000;
  sleepTimeoutSec = 60;

  serverConfigVersion = 0;
  language = Language::UK;
}

}  // namespace iot
