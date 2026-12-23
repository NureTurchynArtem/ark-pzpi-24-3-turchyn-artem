#include "TelemetryMath.h"

#include <cmath>
#include <cstddef>

namespace iot {

namespace {

/** Опорні точки типової кривої розряду Li-Ion елемента 18650 (напруга -> %) */
struct SocPoint {
  float voltageMv;
  float percent;
};

constexpr SocPoint kLiIonCurve[] = {
    {3000.0f, 0.0f},
    {3300.0f, 5.0f},
    {3500.0f, 12.0f},
    {3600.0f, 22.0f},
    {3700.0f, 40.0f},
    {3750.0f, 52.0f},
    {3800.0f, 63.0f},
    {3870.0f, 74.0f},
    {3950.0f, 84.0f},
    {4050.0f, 93.0f},
    {4200.0f, 100.0f},
};

constexpr size_t kLiIonCurveSize = sizeof(kLiIonCurve) / sizeof(kLiIonCurve[0]);
constexpr float kAdcMax = 4095.0f;
constexpr float kMinVoltageMv = 3000.0f;
constexpr float kMaxVoltageMv = 4200.0f;
constexpr float kMinRssiDbm = -95.0f;
constexpr float kMaxRssiDbm = -45.0f;

}  // namespace

TelemetryMath::TelemetryMath(float voltageAlpha, float rssiAlpha)
    : voltageAlpha_(voltageAlpha),
      rssiAlpha_(rssiAlpha),
      hasVoltage_(false),
      filteredVoltageMv_(3900.0f),
      lastBatteryPct_(78.0f),
      hasRssi_(false),
      filteredRssiDbm_(-60.0f),
      lastRssiQuality_(70) {}

void TelemetryMath::reset() {
  hasVoltage_ = false;
  hasRssi_ = false;
}

float TelemetryMath::voltageToSocPercent(float voltageMv) {
  if (voltageMv <= kLiIonCurve[0].voltageMv) {
    return 0.0f;
  }
  if (voltageMv >= kLiIonCurve[kLiIonCurveSize - 1].voltageMv) {
    return 100.0f;
  }

  for (size_t i = 0; i + 1 < kLiIonCurveSize; ++i) {
    const SocPoint& low = kLiIonCurve[i];
    const SocPoint& high = kLiIonCurve[i + 1];
    if (voltageMv >= low.voltageMv && voltageMv <= high.voltageMv) {
      const float fraction =
          (voltageMv - low.voltageMv) / (high.voltageMv - low.voltageMv);
      return low.percent + fraction * (high.percent - low.percent);
    }
  }
  return 0.0f;
}

uint8_t TelemetryMath::rssiToQualityPercent(float rssiDbm) {
  if (rssiDbm <= kMinRssiDbm) {
    return 0;
  }
  if (rssiDbm >= kMaxRssiDbm) {
    return 100;
  }
  const float norm = (rssiDbm - kMinRssiDbm) / (kMaxRssiDbm - kMinRssiDbm);
  return static_cast<uint8_t>(std::lround(norm * 100.0f));
}

float TelemetryMath::updateBatteryFromAdc(uint16_t adcRaw) {
  const float clamped = (adcRaw > 4095u) ? kAdcMax : static_cast<float>(adcRaw);
  const float rawVoltageMv =
      kMinVoltageMv + (clamped / kAdcMax) * (kMaxVoltageMv - kMinVoltageMv);

  if (!hasVoltage_) {
    filteredVoltageMv_ = rawVoltageMv;
    hasVoltage_ = true;
  } else {
    filteredVoltageMv_ =
        (1.0f - voltageAlpha_) * filteredVoltageMv_ + voltageAlpha_ * rawVoltageMv;
  }

  lastBatteryPct_ = std::round(voltageToSocPercent(filteredVoltageMv_) * 10.0f) / 10.0f;
  return lastBatteryPct_;
}

uint8_t TelemetryMath::updateRssi(int8_t rssiDbm) {
  const float sample = static_cast<float>(rssiDbm);
  if (!hasRssi_) {
    filteredRssiDbm_ = sample;
    hasRssi_ = true;
  } else {
    filteredRssiDbm_ =
        (1.0f - rssiAlpha_) * filteredRssiDbm_ + rssiAlpha_ * sample;
  }
  lastRssiQuality_ = rssiToQualityPercent(filteredRssiDbm_);
  return lastRssiQuality_;
}

TelemetrySnapshot TelemetryMath::snapshot() const {
  return TelemetrySnapshot{
      static_cast<uint16_t>(std::lround(filteredVoltageMv_)),
      lastBatteryPct_,
      std::round(filteredRssiDbm_ * 10.0f) / 10.0f,
      lastRssiQuality_,
  };
}

}  // namespace iot
