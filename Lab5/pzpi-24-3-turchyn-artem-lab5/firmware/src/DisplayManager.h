#pragma once

#include <Adafruit_NeoPixel.h>
#include <U8g2lib.h>

#include <atomic>
#include <cstddef>
#include <cstdint>

#include "AssistantFsm.h"
#include "QuickActionMenu.h"
#include "Types.h"

namespace iot {

/** Дані, з яких складається зображення на дисплеї */
struct ScreenModel {
  Language language;
  bool isOnline;
  bool isLowPower;
  uint8_t batteryPct;
  size_t bufferedEvents;

  /** Повідомлення стану RESULT: назва команди або причина помилки */
  const char* notice;

  /** Час поточного дотику та поріг утримання; 0 — датчика не торкаються */
  uint32_t touchMs;
  uint32_t holdMs;

  uint32_t recordingMs;
  uint32_t recordingLeftMs;
  uint32_t confirmationSec;
  uint32_t confirmationLeftSec;
};

/** Показує стан на дисплеї SSD1306 і світлодіодах WS2812 (FE-14) */
class DisplayManager {
 public:
  DisplayManager();

  void begin();

  /** Показує назву пристрою під час запуску */
  void showSplash(const char* serialNumber, Language language);

  /** Оновлює колір і фазу блимання світлодіодів */
  void updateLed(const LedIndication& led, uint32_t brightness, uint32_t nowMs);

  /** Перемальовує екран не частіше ніж раз на 100 мс */
  void render(const ScreenModel& model, const AssistantFsm& fsm,
              const QuickActionMenu& menu, uint32_t nowMs);

 private:
  // Пам'ять дисплея 128×64 поділено на 8 смуг заввишки 8 пікселів
  static constexpr uint8_t kRowCount = 8;
  static constexpr size_t kRowBytes = 128;

  void drawStatusBar(const ScreenModel& model);
  void drawIdle(const ScreenModel& model, const QuickActionMenu& menu);
  void drawRecording(const ScreenModel& model);
  void drawConfirmation(const ScreenModel& model, const PendingCommand& command);
  void drawResult(const ScreenModel& model, ResultKind kind);

  /**
   * Передає змінені частини зображення у фоновій задачі: обмін шиною I2C
   * повільний і не має затримувати опитування кнопок
   */
  void startTransfer();
  static void runTransferTask(void* self);

  /** Друкує текст у рядку 1–4 під службовою смугою */
  void drawLine(uint8_t line, const char* text);

  /** Друкує назву, переносячи її на два рядки, починаючи з line */
  uint8_t drawWrapped(uint8_t line, const char* text);

  /** Смуга внизу екрана: частка value від total */
  void drawProgress(uint32_t value, uint32_t total);

  Adafruit_NeoPixel leds_;
  U8G2_SSD1306_128X64_NONAME_F_HW_I2C oled_;
  TaskHandle_t transferTask_ = nullptr;
  std::atomic<bool> isTransferring_{false};
  uint8_t contrast_ = 200;
  uint8_t shownContrast_ = 0;
  uint8_t changedRows_ = 0;
  uint8_t shownFrame_[kRowCount * kRowBytes] = {};
  uint32_t lastRenderMs_ = 0;
  uint32_t shownColor_ = 0;
  uint32_t shownBrightness_ = 0;
};

}  // namespace iot
