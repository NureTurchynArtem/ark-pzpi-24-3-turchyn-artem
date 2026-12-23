#include "EncoderAccelerator.h"

#include <cmath>

namespace iot {

EncoderAccelerator::EncoderAccelerator(uint8_t baseStep,
                                       float accelGain,
                                       uint8_t maxMultiplier)
    : baseStep_(1),
      accelGain_(0.8f),
      maxMultiplier_(8),
      hasPrevious_(false),
      lastDirection_(0),
      lastStepMs_(0) {
  configure(baseStep, accelGain, maxMultiplier);
}

void EncoderAccelerator::configure(uint8_t baseStep,
                                   float accelGain,
                                   uint8_t maxMultiplier) {
  baseStep_ = (baseStep < 1) ? 1 : (baseStep > 10 ? 10 : baseStep);
  accelGain_ = (accelGain < 0.0f) ? 0.0f : (accelGain > 3.0f ? 3.0f : accelGain);
  maxMultiplier_ = (maxMultiplier < 1) ? 1 : maxMultiplier;
}

void EncoderAccelerator::reset() {
  hasPrevious_ = false;
  lastDirection_ = 0;
  lastStepMs_ = 0;
}

EncoderStepResult EncoderAccelerator::step(int8_t direction, uint32_t nowMs) {
  EncoderStepResult result{false, 0, 1, 0.0f};
  if (direction == 0) {
    return result;
  }
  const int8_t normDir = (direction > 0) ? 1 : -1;

  if (hasPrevious_) {
    const uint32_t dt = nowMs - lastStepMs_;
    // Відкидаємо брязкіт контактів енкодера
    if (dt < kDebounceMs) {
      return result;
    }

    // При зміні напрямку обертання інерція прискорення скидається
    if (normDir == lastDirection_ && dt < kSlowIntervalMs && accelGain_ > 0.0f) {
      const uint32_t clampedDt = (dt < kMinIntervalMs) ? kMinIntervalMs : dt;
      const float ratio =
          static_cast<float>(kSlowIntervalMs) / static_cast<float>(clampedDt);
      const float boost = accelGain_ * std::pow(ratio - 1.0f, kExponentGamma);
      uint32_t mult = 1u + static_cast<uint32_t>(std::floor(boost));
      if (mult > maxMultiplier_) {
        mult = maxMultiplier_;
      }
      result.multiplier = static_cast<uint8_t>(mult);
      result.angularSpeedStepsPerSec = 1000.0f / static_cast<float>(clampedDt);
    } else if (dt > 0) {
      result.angularSpeedStepsPerSec = 1000.0f / static_cast<float>(dt);
    }
  }

  hasPrevious_ = true;
  lastDirection_ = normDir;
  lastStepMs_ = nowMs;

  result.accepted = true;
  result.delta = static_cast<int32_t>(normDir) *
                 static_cast<int32_t>(baseStep_) *
                 static_cast<int32_t>(result.multiplier);
  return result;
}

}  // namespace iot
