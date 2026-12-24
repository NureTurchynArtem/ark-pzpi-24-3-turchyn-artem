#pragma once

#include <cstdint>

#include "Types.h"

namespace iot {

/**
 * Адаптивний контролер мережевого транспорту та енергозбереження (FE-16):
 * 1) оцінка часу відгуку сервера за алгоритмом RFC 6298 (SRTT, RTTVAR, RTO);
 * 2) експоненційна затримка повторних спроб із джитером;
 * 3) адаптивний інтервал опитування сервера залежно від стану й простою.
 */
class AdaptiveTransport {
 public:
  AdaptiveTransport(uint32_t pollActiveMs = 1000,
                    uint32_t pollIdleMs = 8000,
                    uint32_t sleepTimeoutSec = 60);

  /** Оновлює інтервали опитування та тайм-аут режиму енергозбереження */
  void configure(uint32_t pollActiveMs,
                 uint32_t pollIdleMs,
                 uint32_t sleepTimeoutSec);

  /** Реєструє успішний HTTP-обмін із часом відгуку rttMs (оновлює SRTT/RTO) */
  void recordSuccess(uint32_t rttMs);

  /**
   * Реєструє помилку мережі, збільшує лічильник спроб і обчислює адаптивну
   * затримку повтору з джитером (у мс); jitterUnit — число в діапазоні [0; 1]
   */
  uint32_t recordFailure(uint32_t nowMs, float jitterUnit);

  /** Чи дозволено чергову спробу відправлення у момент nowMs */
  bool canRetry(uint32_t nowMs) const;

  /**
   * Повертає оптимальний інтервал опитування GET /api/device/state (мс)
   * залежно від поточного стану автомата та тривалості простою
   */
  uint32_t computePollIntervalMs(DeviceState state,
                                 uint32_t idleElapsedMs) const;

  /** Чи перейшов пристрій у режим зниженого енергоспоживання */
  bool isLowPowerMode(DeviceState state, uint32_t idleElapsedMs) const;

  uint32_t rtoMs() const { return rtoMs_; }
  float srttMs() const { return srttMs_; }
  float rttVarMs() const { return rttVarMs_; }
  uint8_t consecutiveFailures() const { return consecutiveFailures_; }
  bool hasRttSample() const { return hasSample_; }

 private:
  static constexpr float kAlpha = 0.125f;  // 1/8 за RFC 6298
  static constexpr float kBeta = 0.25f;    // 1/4 за RFC 6298
  static constexpr uint32_t kMinRtoMs = 2500;
  static constexpr uint32_t kMaxRtoMs = 15000;
  static constexpr uint32_t kBaseBackoffMs = 1500;
  static constexpr uint32_t kMaxBackoffMs = 60000;

  uint32_t pollActiveMs_;
  uint32_t pollIdleMs_;
  uint32_t sleepTimeoutSec_;

  bool hasSample_;
  float srttMs_;
  float rttVarMs_;
  uint32_t rtoMs_;

  uint8_t consecutiveFailures_;
  uint32_t nextRetryAtMs_;
};

}  // namespace iot
