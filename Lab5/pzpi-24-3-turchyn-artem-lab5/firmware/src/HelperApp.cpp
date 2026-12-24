#include "HelperApp.h"

#include <WiFi.h>

#include <cstdio>

#include "TextLayout.h"

namespace iot {

namespace {
constexpr uint32_t kTouchSamplePeriodMs = 20;
constexpr uint32_t kTelemetrySamplePeriodMs = 200;
constexpr uint32_t kRotationPauseMs = 500;
constexpr uint32_t kEditingTimeoutMs = 60000;
constexpr uint32_t kFactoryResetHoldMs = 3000;
}  // namespace

void HelperApp::begin() {
  console_.begin(SERIAL_BAUD_RATE);
  panel_.begin();
  bootTag_ = esp_random();
  const bool isRestored = store_.loadConfig(config_);
  eventSeq_ = store_.loadEventSeq();
  store_.loadEventBuffer(buffer_);
  applyConfig();

  console_.log("Allowed Actions, прошивка %s, пристрій %s", FIRMWARE_VERSION,
               config_.serialNumber);
  console_.log("[NVS] Налаштування %s, подій у буфері: %u",
               isRestored ? "відновлено" : "заводські",
               static_cast<unsigned>(buffer_.size()));
  console_.log("Введіть help, щоб побачити команди консолі");

  display_.begin();
  display_.showSplash(config_.serialNumber, config_.language);

  // Кнопка ACTION, утримана під час увімкнення, повертає заводські параметри
  const uint32_t startedAtMs = millis();
  while (panel_.isActionPressed() &&
         millis() - startedAtMs < kFactoryResetHoldMs) {
    delay(20);
  }
  if (millis() - startedAtMs >= kFactoryResetHoldMs) {
    store_.factoryReset(config_);
    buffer_.clear();
    applyConfig();
    console_.log("[NVS] Повернуто заводські налаштування");
  }

  lastActivityMs_ = millis();
  network_.begin();
  network_.connect(config_);
  console_.log("[МЕРЕЖА] Підключення до Wi-Fi «%s»", config_.wifiSsid);
}

void HelperApp::applyConfig() {
  touch_.configure(config_.touchZThreshold, config_.touchHysteresis,
                   config_.holdMs);
  encoder_.configure(config_.encoderStep, config_.encoderAccelGain);
  transport_.configure(config_.pollActiveMs, config_.pollIdleMs,
                       config_.sleepTimeoutSec);
  fsm_.configure(config_.recordingTimeoutMs);
}

void HelperApp::readInputs(uint32_t nowMs) {
  handleAction(button_.update(panel_.isActionPressed(), nowMs), nowMs);
  if (knob_.update(panel_.isKnobPressed(), nowMs) ==
      ButtonAction::SHORT_PRESS) {
    handleKnobPress(nowMs);
  }

  EncoderPulse pulse;
  while (panel_.takePulse(pulse)) {
    handleRotation(pulse, nowMs);
  }
  // Серія клацань надсилається однією подією після паузи в обертанні
  if (rotationSum_ != 0 && nowMs - lastRotationMs_ >= kRotationPauseMs) {
    addEvent(EventType::ENCODER_TURN, &rotationSum_);
    rotationSum_ = 0;
  }

  if (nowMs - lastTouchSampleMs_ >= kTouchSamplePeriodMs) {
    lastTouchSampleMs_ = nowMs;
    const bool wasCalibrated = touch_.isCalibrated();
    const TouchReading reading = touch_.update(panel_.readTouch(), nowMs);
    if (!wasCalibrated && touch_.isCalibrated()) {
      console_.log("[ДОТИК] Датчик калібровано: база %.0f, шум σ %.1f",
                   reading.baseline, reading.stdDev);
    }
    handleTouch(reading.gesture, reading.durationMs, nowMs);
  }
}

void HelperApp::handleAction(ButtonAction action, uint32_t nowMs) {
  if (action == ButtonAction::NONE) {
    return;
  }
  lastActivityMs_ = nowMs;
  switch (action) {
    case ButtonAction::SHORT_PRESS:
      addEvent(EventType::BUTTON_SHORT);
      menu_.setEditing(false);
      if (!fsm_.startRecording(nowMs)) {
        break;
      }
      if (network_.isOnline()) {
        console_.log("[СТАН] Слухаю запит (%u с)",
                     static_cast<unsigned>(config_.recordingTimeoutMs / 1000));
      } else {
        setNotice("Немає зв'язку, подію збережено в буфері",
                  "No connection, event is buffered");
        fsm_.showResult(ResultKind::ERROR, nowMs);
      }
      break;
    case ButtonAction::DOUBLE_PRESS:
      addEvent(EventType::BUTTON_DOUBLE);
      launchQuickAction(nowMs);
      break;
    case ButtonAction::LONG_PRESS:
      addEvent(EventType::BUTTON_LONG);
      cancelOperation(nowMs);
      break;
    case ButtonAction::NONE:
      break;
  }
}

void HelperApp::cancelOperation(uint32_t nowMs) {
  if (fsm_.state() == DeviceState::AWAITING_CONFIRMATION) {
    // Команду скасовує сервер, тому пристрій чекає на його відповідь
    isDecisionSent_ = true;
    fsm_.startExecuting(nowMs);
  } else if (fsm_.state() == DeviceState::RECORDING || menu_.isEditing()) {
    menu_.setEditing(false);
    menu_.resetValue();
    setNotice("Запит скасовано", "Request cancelled");
    fsm_.showResult(ResultKind::CANCELLED, nowMs);
  }
}

void HelperApp::handleKnobPress(uint32_t nowMs) {
  lastActivityMs_ = nowMs;
  if (fsm_.state() != DeviceState::IDLE || !menu_.selected()) {
    return;
  }
  if (menu_.isEditing()) {
    launchQuickAction(nowMs);
  } else {
    menu_.setEditing(true);
    encoder_.reset();
    console_.log("[ЕНКОДЕР] Змініть значення та натисніть на вісь ще раз");
  }
}

void HelperApp::handleRotation(const EncoderPulse& pulse, uint32_t nowMs) {
  lastActivityMs_ = nowMs;
  const EncoderStepResult step = encoder_.step(pulse.direction, pulse.atMs);
  if (!step.accepted || fsm_.state() != DeviceState::IDLE) {
    return;
  }
  lastRotationMs_ = nowMs;
  if (!menu_.isEditing()) {
    menu_.selectNext(pulse.direction);
    rotationSum_ += pulse.direction;
    if (const QuickAction* action = menu_.selected()) {
      console_.log("[ЕНКОДЕР] Дія %u з %u: «%s»",
                   static_cast<unsigned>(menu_.selectedIndex() + 1),
                   static_cast<unsigned>(menu_.count()), action->nameUk);
    }
    return;
  }
  menu_.changeValue(step.delta);
  rotationSum_ += step.delta;
  console_.log("[ЕНКОДЕР] %.1f клац./с, множник x%u, значення %.1f",
               step.angularSpeedStepsPerSec, step.multiplier, menu_.value());
}

void HelperApp::launchQuickAction(uint32_t nowMs) {
  const QuickAction* action = menu_.selected();
  if (!action || fsm_.state() != DeviceState::IDLE) {
    return;
  }
  menu_.setEditing(false);
  if (!network_.isOnline()) {
    setNotice("Немає зв'язку", "No connection");
    fsm_.showResult(ResultKind::ERROR, nowMs);
    return;
  }
  quickAction_.actionId = action->id;
  quickAction_.value = menu_.value();
  std::snprintf(quickAction_.idempotencyKey,
                sizeof(quickAction_.idempotencyKey), "%s-qa-%08lx-%lu",
                config_.serialNumber, static_cast<unsigned long>(bootTag_),
                static_cast<unsigned long>(nowMs));
  isQuickActionRequested_ = true;
  fsm_.startExecuting(nowMs);
  console_.log("[КОМАНДА] Швидка дія «%s», значення %.1f", action->nameUk,
               quickAction_.value);
}

void HelperApp::handleTouch(TouchGesture gesture, uint32_t durationMs,
                            uint32_t nowMs) {
  if (gesture == TouchGesture::NONE) {
    return;
  }
  lastActivityMs_ = nowMs;
  const bool isHold = gesture == TouchGesture::HOLD;
  console_.log("[ДОТИК] %s %u мс (база %.0f, σ %.1f, z %.1f)",
               isHold ? "Утримання" : "Короткий дотик",
               static_cast<unsigned>(durationMs), touch_.baseline(),
               touch_.stdDev(), touch_.peakZScore());

  const int32_t value = static_cast<int32_t>(durationMs);
  addEvent(isHold ? EventType::TOUCH_HOLD : EventType::TOUCH_TAP, &value);
  if (fsm_.state() != DeviceState::AWAITING_CONFIRMATION) {
    return;
  }
  if (fsm_.pendingCommand().mode == ConfirmationMode::TAP) {
    isDecisionSent_ = true;
    fsm_.startExecuting(nowMs);
  } else if (!isHold) {
    console_.log("[КОМАНДА] Ця команда потребує утримання %u мс",
                 static_cast<unsigned>(config_.holdMs));
  }
}

void HelperApp::addEvent(EventType type, const int32_t* value) {
  eventSeq_ += 1;
  store_.saveEventSeq(eventSeq_);

  DeviceEvent event = {};
  // Мітка запуску не дає номерам повторитися після скидання лічильника
  std::snprintf(event.eventUid, sizeof(event.eventUid), "%s-%06lx-%lu",
                config_.serialNumber,
                static_cast<unsigned long>(bootTag_ & 0xFFFFFFu),
                static_cast<unsigned long>(eventSeq_));
  event.seq = eventSeq_;
  event.type = type;
  if (value) {
    event.hasValue = true;
    event.value = *value;
  }
  if (fsm_.state() == DeviceState::AWAITING_CONFIRMATION) {
    event.hasCommandId = true;
    event.commandId = fsm_.pendingCommand().id;
  }
  event.isClockSynced = isClockSynced_;
  event.occurredAtMs = bootEpochMs_ + millis();

  buffer_.push(event);
  store_.saveEventBuffer(buffer_);
  console_.log("[ПОДІЯ] №%lu %s, у буфері: %u",
               static_cast<unsigned long>(event.seq), eventTypeName(type),
               static_cast<unsigned>(buffer_.size()));
}

void HelperApp::setNotice(const char* uk, const char* en) {
  copyText(noticeUk_, uk);
  copyText(noticeEn_, en);
}

void HelperApp::updateState(uint32_t nowMs) {
  if (menu_.isEditing() && nowMs - lastActivityMs_ >= kEditingTimeoutMs) {
    menu_.setEditing(false);
    menu_.resetValue();
  }

  const DeviceState previous = fsm_.state();
  if (!fsm_.tick(nowMs)) {
    return;
  }
  if (previous == DeviceState::RECORDING) {
    setNotice("Запит не надійшов", "No request received");
  } else if (previous == DeviceState::EXECUTING) {
    setNotice("Сервер не відповів", "No server response");
    isQuickActionRequested_ = false;
    trackedCommandId_ = 0;
  } else if (previous == DeviceState::AWAITING_CONFIRMATION) {
    setNotice(fsm_.pendingCommand().nameUk, fsm_.pendingCommand().nameEn);
    trackedCommandId_ = 0;
  }
  if (previous != DeviceState::RESULT) {
    console_.log("[СТАН] %s: час очікування минув", deviceStateName(previous));
  }
}

void HelperApp::measureTelemetry(uint32_t nowMs) {
  if (nowMs - lastTelemetrySampleMs_ < kTelemetrySamplePeriodMs) {
    return;
  }
  lastTelemetrySampleMs_ = nowMs;
  telemetry_.updateBatteryFromAdc(panel_.readBattery());
  if (WiFi.status() == WL_CONNECTED) {
    telemetry_.updateRssi(WiFi.RSSI());
  }
}

void HelperApp::showState(uint32_t nowMs) {
  const bool isOnline = network_.isOnline();
  const bool isSaving = isLowPower(nowMs);
  const uint32_t brightness =
      isSaving ? config_.ledBrightness / 4 + 5 : config_.ledBrightness;
  display_.updateLed(fsm_.indication(nowMs, isOnline), brightness,
                     nowMs);

  ScreenModel model = {};
  model.language = config_.language;
  model.isOnline = isOnline;
  model.isLowPower = isSaving;
  model.batteryPct =
      static_cast<uint8_t>(telemetry_.snapshot().batteryPct + 0.5f);
  model.bufferedEvents = buffer_.size();
  model.notice = config_.language == Language::UK ? noticeUk_ : noticeEn_;
  model.touchMs = touch_.currentHoldMs(nowMs);
  model.holdMs = config_.holdMs;
  model.recordingMs = config_.recordingTimeoutMs;
  model.recordingLeftMs = fsm_.remainingRecordingMs(nowMs);
  model.confirmationSec = config_.confirmationTtlSec;
  model.confirmationLeftSec = fsm_.remainingConfirmationSec(nowMs);
  display_.render(model, fsm_, menu_, nowMs);
}

bool HelperApp::isLowPower(uint32_t nowMs) const {
  return transport_.isLowPowerMode(fsm_.state(), nowMs - lastActivityMs_);
}

}  // namespace iot
