#include "AdaptiveTouchDetector.h"

#include <cmath>

namespace iot {

AdaptiveTouchDetector::AdaptiveTouchDetector(float zOnThreshold,
                                             float hysteresisRatio,
                                             uint32_t holdDurationMs,
                                             float ewmaAlpha,
                                             float minStdDev)
    : zOn_(zOnThreshold),
      hysteresis_(hysteresisRatio),
      holdMs_(holdDurationMs),
      alpha_(ewmaAlpha),
      minStdDev_(minStdDev),
      calibrated_(false),
      calCount_(0),
      calSum_(0.0f),
      calSqSum_(0.0f),
      mean_(0.0f),
      variance_(0.0f),
      lastZScore_(0.0f),
      touched_(false),
      holdEmitted_(false),
      aboveCount_(0),
      belowCount_(0),
      touchStartMs_(0) {
  configure(zOnThreshold, hysteresisRatio, holdDurationMs);
}

void AdaptiveTouchDetector::resetCalibration() {
  calibrated_ = false;
  calCount_ = 0;
  calSum_ = 0.0f;
  calSqSum_ = 0.0f;
  mean_ = 0.0f;
  variance_ = 0.0f;
  lastZScore_ = 0.0f;
  touched_ = false;
  holdEmitted_ = false;
  aboveCount_ = 0;
  belowCount_ = 0;
  touchStartMs_ = 0;
}

void AdaptiveTouchDetector::configure(float zOnThreshold,
                                      float hysteresisRatio,
                                      uint32_t holdDurationMs) {
  zOn_ = (zOnThreshold < 2.0f) ? 2.0f : (zOnThreshold > 12.0f ? 12.0f : zOnThreshold);
  hysteresis_ = (hysteresisRatio < 0.3f)
                    ? 0.3f
                    : (hysteresisRatio > 0.9f ? 0.9f : hysteresisRatio);
  holdMs_ = (holdDurationMs < 300) ? 300 : (holdDurationMs > 10000 ? 10000 : holdDurationMs);
}

float AdaptiveTouchDetector::stdDev() const {
  const float sigma = std::sqrt(variance_ > 0.0f ? variance_ : 0.0f);
  return (sigma > minStdDev_) ? sigma : minStdDev_;
}

uint32_t AdaptiveTouchDetector::currentHoldMs(uint32_t nowMs) const {
  return touched_ ? (nowMs - touchStartMs_) : 0;
}

TouchReading AdaptiveTouchDetector::update(float rawSample, uint32_t nowMs) {
  TouchReading out{TouchGesture::NONE, 0, rawSample, mean_, stdDev(), 0.0f, touched_};

  // Етап початкового калібрування базової лінії та дисперсії шуму
  if (!calibrated_) {
    calSum_ += rawSample;
    calSqSum_ += rawSample * rawSample;
    calCount_ += 1;
    mean_ = calSum_ / static_cast<float>(calCount_);

    if (calCount_ >= kCalibrationSamples) {
      const float meanSq = calSqSum_ / static_cast<float>(calCount_);
      const float var = meanSq - mean_ * mean_;
      variance_ = (var > 0.0f) ? var : 0.0f;
      calibrated_ = true;
    }
    out.baseline = mean_;
    out.stdDev = stdDev();
    return out;
  }

  // Нормоване відхилення від базової лінії (z-показник)
  const float sigma = stdDev();
  const float z = std::fabs(rawSample - mean_) / sigma;
  lastZScore_ = z;
  const float zOff = zOn_ * hysteresis_;

  if (!touched_) {
    if (z >= zOn_) {
      aboveCount_ += 1;
      if (aboveCount_ >= kDebounceSamples) {
        touched_ = true;
        holdEmitted_ = false;
        touchStartMs_ = nowMs;
        peakZScore_ = z;
        belowCount_ = 0;
      }
    } else {
      aboveCount_ = 0;
      // Дотику немає: ковзне середнє бази та дисперсії шуму
      const float delta = rawSample - mean_;
      mean_ += alpha_ * delta;
      variance_ = (1.0f - alpha_) * (variance_ + alpha_ * delta * delta);
    }
  } else {
    const uint32_t heldMs = nowMs - touchStartMs_;
    peakZScore_ = std::fmax(peakZScore_, z);
    if (heldMs >= kStuckTouchMs) {
      resetCalibration();
      return out;
    }
    // Фіксуємо утримання одразу після досягнення порогу holdMs
    if (!holdEmitted_ && heldMs >= holdMs_) {
      holdEmitted_ = true;
      out.gesture = TouchGesture::HOLD;
      out.durationMs = heldMs;
    }

    if (z <= zOff) {
      belowCount_ += 1;
      if (belowCount_ >= kDebounceSamples) {
        touched_ = false;
        aboveCount_ = 0;
        belowCount_ = 0;
        if (!holdEmitted_ && heldMs >= kMinTapDurationMs) {
          out.gesture = TouchGesture::TAP;
          out.durationMs = heldMs;
        }
      }
    } else {
      belowCount_ = 0;
    }
  }

  out.baseline = mean_;
  out.stdDev = stdDev();
  out.zScore = lastZScore_;
  out.isTouched = touched_;
  return out;
}

}  // namespace iot
