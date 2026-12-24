#pragma once

#include <cstdint>

namespace iot {

/** Результат обробки кроку поворотного енкодера */
struct EncoderStepResult {
  bool accepted;
  int32_t delta;
  uint8_t multiplier;
  float angularSpeedStepsPerSec;
};

/**
 * Обчислює величину кроку поворотного енкодера з нелінійним прискоренням
 * залежно від кутової швидкості обертання (FE-12). Повільне обертання дає
 * точний крок +/-baseStep, швидке — прискорене прокручування.
 */
class EncoderAccelerator {
 public:
  EncoderAccelerator(uint8_t baseStep = 1,
                     float accelGain = 1.5f,
                     uint8_t maxMultiplier = 8);

  /** Оновлює базовий крок та коефіцієнт прискорення */
  void configure(uint8_t baseStep, float accelGain, uint8_t maxMultiplier = 8);

  /** Скидає історію попереднього імпульсу */
  void reset();

  /**
   * Обробляє одиничний імпульс енкодера (direction: +1 або -1) у момент nowMs
   * і повертає підсумкову зміну значення з урахуванням прискорення
   */
  EncoderStepResult step(int8_t direction, uint32_t nowMs);

 private:
  static constexpr uint32_t kDebounceMs = 4;
  static constexpr uint32_t kSlowIntervalMs = 250;
  static constexpr uint32_t kMinIntervalMs = 20;
  static constexpr float kExponentGamma = 1.35f;

  uint8_t baseStep_;
  float accelGain_;
  uint8_t maxMultiplier_;
  bool hasPrevious_;
  int8_t lastDirection_;
  uint32_t lastStepMs_;
};

}  // namespace iot
