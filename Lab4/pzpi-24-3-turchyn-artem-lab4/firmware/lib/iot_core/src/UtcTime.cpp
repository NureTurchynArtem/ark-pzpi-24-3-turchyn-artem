#include "UtcTime.h"

#include <cstdio>

namespace iot {

namespace {

constexpr int64_t kMsPerDay = 86400000;

/** Кількість діб від 1970-01-01 до вказаної дати григоріанського календаря */
int64_t daysFromCivil(int year, int month, int day) {
  const int shifted = (month <= 2) ? year - 1 : year;
  const int era = shifted / 400;
  const int yearOfEra = shifted - era * 400;
  const int dayOfYear = (153 * (month + (month > 2 ? -3 : 9)) + 2) / 5 + day - 1;
  const int dayOfEra =
      yearOfEra * 365 + yearOfEra / 4 - yearOfEra / 100 + dayOfYear;
  return static_cast<int64_t>(era) * 146097 + dayOfEra - 719468;
}

/** Перетворює кількість діб від 1970-01-01 на дату */
void civilFromDays(int64_t days, int& year, int& month, int& day) {
  const int64_t shifted = days + 719468;
  const int64_t era = shifted / 146097;
  const int dayOfEra = static_cast<int>(shifted - era * 146097);
  const int yearOfEra =
      (dayOfEra - dayOfEra / 1460 + dayOfEra / 36524 - dayOfEra / 146096) / 365;
  const int dayOfYear =
      dayOfEra - (365 * yearOfEra + yearOfEra / 4 - yearOfEra / 100);
  const int monthIndex = (5 * dayOfYear + 2) / 153;
  day = dayOfYear - (153 * monthIndex + 2) / 5 + 1;
  month = monthIndex + (monthIndex < 10 ? 3 : -9);
  year = static_cast<int>(yearOfEra + era * 400) + (month <= 2 ? 1 : 0);
}

}  // namespace

uint64_t parseIso8601Utc(const char* text) {
  int year = 0, month = 0, day = 0, hour = 0, minute = 0, second = 0, ms = 0;
  if (!text || std::sscanf(text, "%4d-%2d-%2dT%2d:%2d:%2d.%3dZ", &year, &month,
                           &day, &hour, &minute, &second, &ms) != 7) {
    return 0;
  }
  if (year < 1970 || month < 1 || month > 12 || day < 1 || day > 31) {
    return 0;
  }
  const int64_t timeOfDay =
      ((hour * 60LL + minute) * 60LL + second) * 1000LL + ms;
  return static_cast<uint64_t>(daysFromCivil(year, month, day) * kMsPerDay +
                               timeOfDay);
}

void formatIso8601Utc(uint64_t epochMs, char* out, size_t size) {
  const int64_t total = static_cast<int64_t>(epochMs);
  int year = 0, month = 0, day = 0;
  civilFromDays(total / kMsPerDay, year, month, day);
  const int timeOfDay = static_cast<int>(total % kMsPerDay);
  std::snprintf(out, size, "%04d-%02d-%02dT%02d:%02d:%02d.%03dZ", year, month,
                day, timeOfDay / 3600000, timeOfDay / 60000 % 60,
                timeOfDay / 1000 % 60, timeOfDay % 1000);
}

uint64_t estimateBootEpochMs(uint64_t serverMs, uint32_t rttMs,
                             uint32_t uptimeMs) {
  return serverMs + rttMs / 2u - uptimeMs;
}

}  // namespace iot
