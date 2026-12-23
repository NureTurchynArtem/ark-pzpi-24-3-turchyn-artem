#pragma once

#include <cstddef>

#include "Types.h"

namespace iot {

/** Результат зміни параметра через консоль */
enum class SetStatus : uint8_t {
  OK,
  UNKNOWN_KEY,
  NOT_A_NUMBER,
  OUT_OF_RANGE,
  INVALID_TEXT
};

/** Числовий параметр: назва в консолі, межі та поле конфігурації */
struct NumericParameter {
  const char* key;
  float min;
  float max;
  uint32_t DeviceConfig::*integerField;
  float DeviceConfig::*realField;
};

/** Перелік числових параметрів — єдине джерело допустимих меж */
extern const NumericParameter kNumericParameters[];
extern const size_t kNumericParameterCount;

/** Шукає числовий параметр за назвою; nullptr, якщо такого немає */
const NumericParameter* findNumericParameter(const char* key);

/** Поточне значення числового параметра */
float readParameter(const DeviceConfig& config, const NumericParameter& parameter);

/**
 * Перевіряє та змінює параметр за текстовою назвою і значенням. Некоректне
 * значення відхиляється, а конфігурація залишається без змін.
 */
SetStatus setParameter(DeviceConfig& config, const char* key, const char* value);

/** Повертає всі числові параметри в допустимі межі */
void clampParameters(DeviceConfig& config);

}  // namespace iot
