#include "DisplayManager.h"

#include <Wire.h>

#include <algorithm>
#include <cstdio>
#include <cstring>

#include "Pins.h"
#include "TextLayout.h"

namespace iot {

namespace {

constexpr uint16_t kLedCount = 16;
constexpr uint32_t kRenderPeriodMs = 100;
constexpr uint8_t kScreenWidth = 128;
constexpr uint8_t kLineCharacters = 21;  // 128 пікселів / 6 пікселів на символ
constexpr uint8_t kFirstLineY = 24;
constexpr uint8_t kLineHeight = 11;
constexpr uint32_t kI2cFrequencyHz = 400000;
constexpr size_t kTextSize = 132;
constexpr uint32_t kTaskStackBytes = 3072;
constexpr BaseType_t kDisplayCore = 0;  // Основний цикл працює на ядрі 1

/** Обирає текст мовою інтерфейсу */
const char* tr(Language language, const char* uk, const char* en) {
  return language == Language::UK ? uk : en;
}

}  // namespace

DisplayManager::DisplayManager()
    : leds_(kLedCount, pins::kLed, NEO_GRB + NEO_KHZ800),
      oled_(U8G2_R0, U8X8_PIN_NONE) {}

void DisplayManager::begin() {
  leds_.begin();
  leds_.show();
  Wire.begin(pins::kI2cSda, pins::kI2cScl);
  oled_.setBusClock(kI2cFrequencyHz);
  oled_.begin();
  oled_.setFont(u8g2_font_6x12_t_cyrillic);
  xTaskCreatePinnedToCore(runTransferTask, "display", kTaskStackBytes, this, 1,
                          &transferTask_, kDisplayCore);
}

void DisplayManager::startTransfer() {
  // Передавання всього кадру триває десятки мілісекунд, тому на дисплей
  // надсилаються лише ті смуги зображення, які змінилися
  changedRows_ = 0;
  for (uint8_t row = 0; row < kRowCount; ++row) {
    const uint8_t* drawn = oled_.getBufferPtr() + row * kRowBytes;
    uint8_t* shown = shownFrame_ + row * kRowBytes;
    if (std::memcmp(drawn, shown, kRowBytes) != 0) {
      std::memcpy(shown, drawn, kRowBytes);
      changedRows_ |= 1u << row;
    }
  }
  if (changedRows_ != 0 || contrast_ != shownContrast_) {
    isTransferring_ = true;
    xTaskNotifyGive(transferTask_);
  }
}

void DisplayManager::runTransferTask(void* self) {
  auto* display = static_cast<DisplayManager*>(self);
  for (;;) {
    ulTaskNotifyTake(pdTRUE, portMAX_DELAY);
    if (display->contrast_ != display->shownContrast_) {
      display->oled_.setContrast(display->contrast_);
      display->shownContrast_ = display->contrast_;
    }
    for (uint8_t row = 0; row < kRowCount; ++row) {
      if (display->changedRows_ & (1u << row)) {
        display->oled_.updateDisplayArea(0, row, kRowBytes / 8, 1);
      }
    }
    display->isTransferring_ = false;
  }
}

void DisplayManager::showSplash(const char* serialNumber, Language language) {
  oled_.clearBuffer();
  drawLine(1, "Allowed Actions");
  drawLine(2, serialNumber);
  drawLine(4, tr(language, "Запуск...", "Starting..."));
  startTransfer();
}

void DisplayManager::updateLed(const LedIndication& led, uint32_t brightness,
                               uint32_t nowMs) {
  const bool isLit =
      led.blinkPeriodMs == 0 ||
      nowMs % led.blinkPeriodMs < static_cast<uint32_t>(led.blinkPeriodMs / 2);
  const uint32_t color =
      isLit ? Adafruit_NeoPixel::Color(led.r, led.g, led.b) : 0;
  if (color == shownColor_ && brightness == shownBrightness_) {
    return;
  }
  shownColor_ = color;
  shownBrightness_ = brightness;
  leds_.setBrightness(static_cast<uint8_t>(brightness));
  leds_.fill(color);
  leds_.show();
}

void DisplayManager::render(const ScreenModel& model, const AssistantFsm& fsm,
                            const QuickActionMenu& menu, uint32_t nowMs) {
  if (isTransferring_ || nowMs - lastRenderMs_ < kRenderPeriodMs) {
    return;
  }
  lastRenderMs_ = nowMs;

  oled_.clearBuffer();
  contrast_ = model.isLowPower ? 20 : 200;
  drawStatusBar(model);
  switch (fsm.state()) {
    case DeviceState::IDLE:
      drawIdle(model, menu);
      break;
    case DeviceState::RECORDING:
      drawRecording(model);
      break;
    case DeviceState::AWAITING_CONFIRMATION:
      drawConfirmation(model, fsm.pendingCommand());
      break;
    case DeviceState::EXECUTING:
      drawLine(2, tr(model.language, "Надсилаю на сервер...",
                     "Sending to server..."));
      break;
    case DeviceState::RESULT:
      drawResult(model, fsm.resultKind());
      break;
  }
  startTransfer();
}

void DisplayManager::drawStatusBar(const ScreenModel& model) {
  char text[48];
  if (model.bufferedEvents > 0) {
    std::snprintf(text, sizeof(text), "%s  %s:%u",
                  model.isOnline ? "Wi-Fi" : tr(model.language, "Офлайн", "Offline"),
                  tr(model.language, "буфер", "buffer"),
                  static_cast<unsigned>(model.bufferedEvents));
  } else {
    std::snprintf(text, sizeof(text), "%s",
                  model.isOnline ? "Wi-Fi" : tr(model.language, "Офлайн", "Offline"));
  }
  oled_.drawUTF8(0, 9, text);
  std::snprintf(text, sizeof(text), "%u%%", model.batteryPct);
  oled_.drawUTF8(kScreenWidth - oled_.getUTF8Width(text), 9, text);
  oled_.drawHLine(0, 12, kScreenWidth);
}

void DisplayManager::drawIdle(const ScreenModel& model,
                              const QuickActionMenu& menu) {
  const QuickAction* action = menu.selected();
  if (!action) {
    drawLine(1, tr(model.language, "Готовий", "Ready"));
    drawLine(2, tr(model.language, "Отримую дії...", "Loading actions..."));
    return;
  }

  char text[kTextSize];
  const char* title =
      model.isLowPower ? tr(model.language, "Енергозбереження", "Power saving")
                       : tr(model.language, "Готовий", "Ready");
  std::snprintf(text, sizeof(text), "%u/%u",
                static_cast<unsigned>(menu.selectedIndex() + 1),
                static_cast<unsigned>(menu.count()));
  if (menu.isEditing()) {
    title = tr(model.language, action->parameterUk, action->parameterEn);
  } else {
    oled_.drawUTF8(kScreenWidth - oled_.getUTF8Width(text), kFirstLineY, text);
  }
  drawLine(1, title);
  drawWrapped(2, tr(model.language, action->nameUk, action->nameEn));

  char value[24];
  formatValue(menu.value(), action->step, action->unit, model.language, value,
              sizeof(value));
  if (menu.isEditing()) {
    // Значення, яке зараз змінюється, виділяється інверсією
    std::snprintf(text, sizeof(text), "  < %s >  ", value);
    const uint8_t width = oled_.getUTF8Width(text);
    oled_.drawBox(0, 49, width, 13);
    oled_.setDrawColor(0);
    oled_.drawUTF8(0, 59, text);
    oled_.setDrawColor(1);
  } else {
    drawLine(4, value);
  }
}

void DisplayManager::drawRecording(const ScreenModel& model) {
  drawLine(1, tr(model.language, "Слухаю запит...", "Listening..."));
  drawLine(3, tr(model.language, "Утримуйте ACTION,", "Hold ACTION"));
  drawLine(4, tr(model.language, "щоб скасувати", "to cancel"));
  drawProgress(model.recordingLeftMs, model.recordingMs);
}

void DisplayManager::drawConfirmation(const ScreenModel& model,
                                      const PendingCommand& command) {
  const uint8_t nextLine =
      drawWrapped(1, tr(model.language, command.nameUk, command.nameEn));
  char text[kTextSize];
  char ignored[kTextSize];
  wrapText(command.parameters, kLineCharacters, text, ignored, sizeof(text));
  drawLine(nextLine, text);

  const char* prompt = tr(model.language, "ТОРКНІТЬСЯ", "TAP");
  if (command.deviceConfirmed) {
    prompt = tr(model.language, "НА ТЕЛЕФОНІ", "ON THE PHONE");
  } else if (command.mode == ConfirmationMode::HOLD_AND_PHONE) {
    prompt = tr(model.language, "УТРИМУЙТЕ", "HOLD");
  }
  std::snprintf(text, sizeof(text), "%s%s %u %s", prompt,
                command.deviceConfirmed ? "" : " TOUCH",
                static_cast<unsigned>(model.confirmationLeftSec),
                tr(model.language, "с", "s"));
  drawLine(4, text);

  const bool isHolding = model.touchMs > 0 && !command.deviceConfirmed &&
                         command.mode == ConfirmationMode::HOLD_AND_PHONE;
  if (isHolding) {
    drawProgress(model.touchMs, model.holdMs);
  } else {
    drawProgress(model.confirmationLeftSec, model.confirmationSec);
  }
}

void DisplayManager::drawResult(const ScreenModel& model, ResultKind kind) {
  const char* title = "";
  switch (kind) {
    case ResultKind::CONFIRMED:
      title = tr(model.language, "ПІДТВЕРДЖЕНО", "CONFIRMED");
      break;
    case ResultKind::CANCELLED:
      title = tr(model.language, "СКАСОВАНО", "CANCELLED");
      break;
    case ResultKind::EXPIRED:
      title = tr(model.language, "ЧАС МИНУВ", "EXPIRED");
      break;
    case ResultKind::ERROR:
      title = tr(model.language, "ПОМИЛКА", "ERROR");
      break;
  }
  drawLine(1, title);
  drawWrapped(3, model.notice);
}

void DisplayManager::drawLine(uint8_t line, const char* text) {
  oled_.drawUTF8(0, kFirstLineY + (line - 1) * kLineHeight, text);
}

uint8_t DisplayManager::drawWrapped(uint8_t line, const char* text) {
  char first[kTextSize];
  char second[kTextSize];
  wrapText(text, kLineCharacters, first, second, kTextSize);
  drawLine(line, first);
  if (second[0] == '\0') {
    return line + 1;
  }
  drawLine(line + 1, second);
  return line + 2;
}

void DisplayManager::drawProgress(uint32_t value, uint32_t total) {
  const uint32_t width =
      total > 0 ? std::min(value, total) * kScreenWidth / total : 0;
  oled_.drawBox(0, 61, static_cast<u8g2_uint_t>(width), 3);
}

}  // namespace iot
