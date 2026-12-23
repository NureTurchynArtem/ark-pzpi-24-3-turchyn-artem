#pragma once

#include <cstdint>

namespace iot {

/** Результат обробки чергового відліку датчика дотику */
enum class TouchGesture : uint8_t {
  NONE = 0,
  TAP = 1,
  HOLD = 2
};

/** Сформована подія датчика дотику із тривалістю та статистикою z-показника */
struct TouchReading {
  TouchGesture gesture;
  uint32_t durationMs;
  float rawValue;
  float baseline;
  float stdDev;
  float zScore;
  bool isTouched;
};

/**
 * Адаптивний детектор дотику на основі експоненційного ковзного середнього
 * базової лінії, оцінки стандартного відхилення, z-показника та гістерезису
 * (FE-12). Під час активного торкання оновлення базової лінії заморожується,
 * щоб тривале утримання не зміщувало опорний рівень.
 */
class AdaptiveTouchDetector {
 public:
  AdaptiveTouchDetector(float zOnThreshold = 4.5f,
                        float hysteresisRatio = 0.6f,
                        uint32_t holdDurationMs = 1500,
                        float ewmaAlpha = 0.05f,
                        float minStdDev = 12.0f);

  /** Перезапускає початкове калібрування базової лінії */
  void resetCalibration();

  /** Оновлює поріг спрацювання, коефіцієнт гістерезису та час утримання */
  void configure(float zOnThreshold,
                 float hysteresisRatio,
                 uint32_t holdDurationMs);

  /**
   * Обробляє черговий відлік АЦП (0..4095) у момент часу nowMs та повертає
   * поточний стан датчика і виявлений жест (TAP або HOLD)
   */
  TouchReading update(float rawSample, uint32_t nowMs);

  bool isCalibrated() const { return calibrated_; }
  bool isTouched() const { return touched_; }
  float baseline() const { return mean_; }
  float stdDev() const;
  float lastZScore() const { return lastZScore_; }
  /** Найбільше відхилення протягом останнього дотику */
  float peakZScore() const { return peakZScore_; }
  uint32_t currentHoldMs(uint32_t nowMs) const;

 private:
  static constexpr uint16_t kCalibrationSamples = 25;
  static constexpr uint32_t kMinTapDurationMs = 40;
  /** Довший «дотик» означає зміщення базової лінії, а не палець */
  static constexpr uint32_t kStuckTouchMs = 15000;
  static constexpr uint8_t kDebounceSamples = 2;

  float zOn_;
  float hysteresis_;
  uint32_t holdMs_;
  float alpha_;
  float minStdDev_;

  bool calibrated_;
  uint16_t calCount_;
  float calSum_;
  float calSqSum_;

  float mean_;
  float variance_;
  float lastZScore_;
  float peakZScore_ = 0.0f;

  bool touched_;
  bool holdEmitted_;
  uint8_t aboveCount_;
  uint8_t belowCount_;
  uint32_t touchStartMs_;
};

}  // namespace iot
