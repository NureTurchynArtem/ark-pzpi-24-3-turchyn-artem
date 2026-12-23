#include "AdaptiveTransport.h"

#include <cmath>

namespace iot {

AdaptiveTransport::AdaptiveTransport(uint32_t pollActiveMs,
                                     uint32_t pollIdleMs,
                                     uint32_t sleepTimeoutSec)
    : pollActiveMs_(1000),
      pollIdleMs_(8000),
      sleepTimeoutSec_(60),
      hasSample_(false),
      srttMs_(0.0f),
      rttVarMs_(0.0f),
      rtoMs_(5000),
      consecutiveFailures_(0),
      nextRetryAtMs_(0) {
  configure(pollActiveMs, pollIdleMs, sleepTimeoutSec);
}

void AdaptiveTransport::configure(uint32_t pollActiveMs,
                                  uint32_t pollIdleMs,
                                  uint32_t sleepTimeoutSec) {
  pollActiveMs_ = (pollActiveMs < 1000) ? 1000 : (pollActiveMs > 15000 ? 15000 : pollActiveMs);
  pollIdleMs_ = (pollIdleMs < pollActiveMs_) ? pollActiveMs_ : (pollIdleMs > 60000 ? 60000 : pollIdleMs);
  sleepTimeoutSec_ = (sleepTimeoutSec < 15) ? 15 : (sleepTimeoutSec > 3600 ? 3600 : sleepTimeoutSec);
}

void AdaptiveTransport::recordSuccess(uint32_t rttMs) {
  const float sample = static_cast<float>(rttMs > 0 ? rttMs : 1);
  if (!hasSample_) {
    // Перше вимірювання за RFC 6298: SRTT = R, RTTVAR = R / 2
    srttMs_ = sample;
    rttVarMs_ = sample * 0.5f;
    hasSample_ = true;
  } else {
    // Подальші вимірювання: експоненційне згладжування середнього і розкиду
    rttVarMs_ = (1.0f - kBeta) * rttVarMs_ + kBeta * std::fabs(srttMs_ - sample);
    srttMs_ = (1.0f - kAlpha) * srttMs_ + kAlpha * sample;
  }

  float computed = srttMs_ + 4.0f * rttVarMs_;
  if (computed < static_cast<float>(kMinRtoMs)) {
    computed = static_cast<float>(kMinRtoMs);
  } else if (computed > static_cast<float>(kMaxRtoMs)) {
    computed = static_cast<float>(kMaxRtoMs);
  }
  rtoMs_ = static_cast<uint32_t>(std::lround(computed));
  consecutiveFailures_ = 0;
  nextRetryAtMs_ = 0;
}

uint32_t AdaptiveTransport::recordFailure(uint32_t nowMs, float jitterUnit) {
  if (consecutiveFailures_ < 10) {
    consecutiveFailures_ += 1;
  }
  // Експоненційне збільшення затримки повтору з рівномірним джитером [0.5; 1.0]
  const uint8_t exponent = (consecutiveFailures_ > 6) ? 6 : (consecutiveFailures_ - 1);
  uint32_t cap = kBaseBackoffMs << exponent;
  if (cap > kMaxBackoffMs) {
    cap = kMaxBackoffMs;
  }
  const float u = (jitterUnit < 0.0f) ? 0.0f : (jitterUnit > 1.0f ? 1.0f : jitterUnit);
  const uint32_t delayMs = static_cast<uint32_t>(std::lround(static_cast<float>(cap) * (0.5f + 0.5f * u)));
  nextRetryAtMs_ = nowMs + delayMs;
  return delayMs;
}

bool AdaptiveTransport::canRetry(uint32_t nowMs) const {
  if (consecutiveFailures_ == 0) {
    return true;
  }
  return static_cast<int32_t>(nowMs - nextRetryAtMs_) >= 0;
}

bool AdaptiveTransport::isLowPowerMode(DeviceState state,
                                       uint32_t idleElapsedMs) const {
  return state == DeviceState::IDLE &&
         idleElapsedMs >= sleepTimeoutSec_ * 1000u;
}

uint32_t AdaptiveTransport::computePollIntervalMs(
    DeviceState state,
    uint32_t idleElapsedMs) const {
  if (state == DeviceState::AWAITING_CONFIRMATION ||
      state == DeviceState::RECORDING ||
      state == DeviceState::EXECUTING) {
    return pollActiveMs_;
  }
  if (isLowPowerMode(state, idleElapsedMs)) {
    const uint32_t lowPower = pollIdleMs_ * 2u;
    return (lowPower > 60000u) ? 60000u : lowPower;
  }
  // Плавний лінійний перехід від активного інтервалу до інтервалу простою
  const uint32_t sleepMs = sleepTimeoutSec_ * 1000u;
  const float ratio = static_cast<float>(idleElapsedMs) / static_cast<float>(sleepMs);
  const float clamped = (ratio < 0.0f) ? 0.0f : (ratio > 1.0f ? 1.0f : ratio);
  return pollActiveMs_ +
         static_cast<uint32_t>(std::lround(
             clamped * static_cast<float>(pollIdleMs_ - pollActiveMs_)));
}

}  // namespace iot
