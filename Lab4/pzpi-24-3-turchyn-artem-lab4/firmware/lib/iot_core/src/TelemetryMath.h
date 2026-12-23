#pragma once

#include <cstdint>

namespace iot {

/** Результат обчислення показників живлення та рівня сигналу Wi-Fi */
struct TelemetrySnapshot {
  uint16_t batteryVoltageMv;
  float batteryPct;
  float rssiDbm;
  uint8_t rssiQuality;
};

/**
 * Математична обробка телеметрії апаратного помічника (FE-16):
 * 1) згладжування показників АЦП напруги батареї та кусково-лінійна
 *    інтерполяція розрядної кривої Li-Ion елемента (3,0–4,2 В);
 * 2) експоненційне згладжування RSSI та нормування якості зв’язку [0..100%].
 */
class TelemetryMath {
 public:
  TelemetryMath(float voltageAlpha = 0.2f, float rssiAlpha = 0.25f);

  /** Скидає стан згладжувальних фільтрів */
  void reset();

  /**
   * Перетворює 12-бітний відлік АЦП (0..4095) на напругу елемента (3000..4200
   * мВ) із згладжуванням EWMA і повертає оцінку заряду у відсотках [0; 100]
   */
  float updateBatteryFromAdc(uint16_t adcRaw);

  /**
   * Оновлює згладжений рівень сигналу Wi-Fi (дБм) і повертає якість сигналу
   * у відсотках [0; 100]
   */
  uint8_t updateRssi(int8_t rssiDbm);

  /** Кусково-лінійна інтерполяція заряду Li-Ion батареї за напругою (мВ) */
  static float voltageToSocPercent(float voltageMv);

  /** Лінійне нормування RSSI з інтервалу [-95; -45] дБм у [0; 100] % */
  static uint8_t rssiToQualityPercent(float rssiDbm);

  TelemetrySnapshot snapshot() const;

 private:
  float voltageAlpha_;
  float rssiAlpha_;

  bool hasVoltage_;
  float filteredVoltageMv_;
  float lastBatteryPct_;

  bool hasRssi_;
  float filteredRssiDbm_;
  uint8_t lastRssiQuality_;
};

}  // namespace iot
