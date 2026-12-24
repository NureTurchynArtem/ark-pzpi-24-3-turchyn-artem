#include "ConfigParameters.h"

#include <cmath>
#include <cstdlib>
#include <cstring>

#include "TextLayout.h"

namespace iot {

// Назва в консолі, найменше й найбільше значення, поле конфігурації
const NumericParameter kNumericParameters[] = {
    {"touch_z", 2.0f, 12.0f, nullptr, &DeviceConfig::touchZThreshold},
    {"touch_hyst", 0.3f, 0.9f, nullptr, &DeviceConfig::touchHysteresis},
    {"hold_ms", 300, 10000, &DeviceConfig::holdMs, nullptr},
    {"enc_step", 1, 10, &DeviceConfig::encoderStep, nullptr},
    {"enc_accel", 0.0f, 3.0f, nullptr, &DeviceConfig::encoderAccelGain},
    {"brightness", 10, 255, &DeviceConfig::ledBrightness, nullptr},
    {"rec_timeout", 3000, 60000, &DeviceConfig::recordingTimeoutMs, nullptr},
    {"poll_active", 1000, 15000, &DeviceConfig::pollActiveMs, nullptr},
    {"poll_idle", 1000, 60000, &DeviceConfig::pollIdleMs, nullptr},
    {"sleep_sec", 15, 3600, &DeviceConfig::sleepTimeoutSec, nullptr},
};
const size_t kNumericParameterCount =
    sizeof(kNumericParameters) / sizeof(kNumericParameters[0]);

namespace {

void writeParameter(DeviceConfig& config, const NumericParameter& parameter,
                    float value) {
  if (parameter.integerField) {
    config.*parameter.integerField = static_cast<uint32_t>(std::lround(value));
  } else {
    config.*parameter.realField = value;
  }
}

SetStatus setText(char* field, size_t size, const char* value) {
  if (value[0] == '\0' || std::strlen(value) >= size) {
    return SetStatus::INVALID_TEXT;
  }
  copyText(field, size, value);
  return SetStatus::OK;
}

bool isHttpUrl(const char* value) {
  return std::strncmp(value, "http://", 7) == 0 ||
         std::strncmp(value, "https://", 8) == 0;
}

}  // namespace

const NumericParameter* findNumericParameter(const char* key) {
  for (const NumericParameter& parameter : kNumericParameters) {
    if (std::strcmp(parameter.key, key) == 0) {
      return &parameter;
    }
  }
  return nullptr;
}

float readParameter(const DeviceConfig& config,
                    const NumericParameter& parameter) {
  return parameter.integerField
             ? static_cast<float>(config.*parameter.integerField)
             : config.*parameter.realField;
}

SetStatus setParameter(DeviceConfig& config, const char* key,
                       const char* value) {
  if (const NumericParameter* parameter = findNumericParameter(key)) {
    char* end = nullptr;
    const float number = std::strtof(value, &end);
    if (end == value || *end != '\0' || !std::isfinite(number)) {
      return SetStatus::NOT_A_NUMBER;
    }
    if (number < parameter->min || number > parameter->max) {
      return SetStatus::OUT_OF_RANGE;
    }
    writeParameter(config, *parameter, number);
    return SetStatus::OK;
  }
  if (std::strcmp(key, "server") == 0) {
    return isHttpUrl(value)
               ? setText(config.serverUrl, sizeof(config.serverUrl), value)
               : SetStatus::INVALID_TEXT;
  }
  if (std::strcmp(key, "serial") == 0) {
    return setText(config.serialNumber, sizeof(config.serialNumber), value);
  }
  if (std::strcmp(key, "key") == 0) {
    return setText(config.deviceKey, sizeof(config.deviceKey), value);
  }
  if (std::strcmp(key, "lang") == 0) {
    if (std::strcmp(value, "uk") != 0 && std::strcmp(value, "en") != 0) {
      return SetStatus::INVALID_TEXT;
    }
    config.language = (value[0] == 'e') ? Language::EN : Language::UK;
    return SetStatus::OK;
  }
  return SetStatus::UNKNOWN_KEY;
}

void clampParameters(DeviceConfig& config) {
  for (const NumericParameter& parameter : kNumericParameters) {
    const float value = readParameter(config, parameter);
    const float bounded = std::fmin(parameter.max, std::fmax(parameter.min, value));
    writeParameter(config, parameter, bounded);
  }
  if (config.pollIdleMs < config.pollActiveMs) {
    config.pollIdleMs = config.pollActiveMs;
  }
}

}  // namespace iot
