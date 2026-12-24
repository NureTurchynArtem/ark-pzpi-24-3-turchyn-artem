#pragma once

#include <Arduino.h>

#include <memory>

#include "AdaptiveTouchDetector.h"
#include "AdaptiveTransport.h"
#include "AssistantFsm.h"
#include "ButtonProcessor.h"
#include "ConfigStore.h"
#include "DisplayManager.h"
#include "EncoderAccelerator.h"
#include "InputPanel.h"
#include "NetworkWorker.h"
#include "QuickActionMenu.h"
#include "RingEventBuffer.h"
#include "SerialConsole.h"
#include "TelemetryMath.h"

namespace iot {

/**
 * Поєднує модулі апаратного помічника: перетворює дії користувача на події,
 * узгоджує стан із сервером і показує його на дисплеї. Методи викликаються
 * по черзі з основного циклу програми.
 */
class HelperApp {
 public:
  /** Відновлює дані з NVS, запускає периферію та підключення до мережі */
  void begin();

  void readConsole(uint32_t nowMs);
  void readInputs(uint32_t nowMs);
  void updateState(uint32_t nowMs);
  void measureTelemetry(uint32_t nowMs);
  void exchangeWithServer(uint32_t nowMs);
  void showState(uint32_t nowMs);

 private:
  // Дії користувача (HelperApp.cpp)
  void handleAction(ButtonAction action, uint32_t nowMs);
  void handleKnobPress(uint32_t nowMs);
  void handleRotation(const EncoderPulse& pulse, uint32_t nowMs);
  void handleTouch(TouchGesture gesture, uint32_t durationMs, uint32_t nowMs);
  void launchQuickAction(uint32_t nowMs);
  void cancelOperation(uint32_t nowMs);
  void addEvent(EventType type, const int32_t* value = nullptr);
  void setNotice(const char* uk, const char* en);
  void applyConfig();

  // Обмін із сервером (HelperNetwork.cpp)
  std::unique_ptr<NetworkJob> createNextJob(uint32_t nowMs);
  void handleResult(const NetworkResult& result, uint32_t nowMs);
  void handleFailure(const NetworkResult& result, uint32_t nowMs);
  void handleServerState(const ServerState& state, uint32_t nowMs);
  void showPendingCommand(const PendingCommand& command, uint32_t nowMs);
  void showResolvedCommand(const ResolvedCommand& command, uint32_t nowMs);
  void synchronizeClock(const NetworkResult& result);
  bool isLowPower(uint32_t nowMs) const;

  // Команди консолі (HelperConsole.cpp)
  void execute(const ConsoleCommand& command, uint32_t nowMs);
  void printStatus();
  void printConfig();
  void changeParameter(const String& key, const String& value);

  ConfigStore store_;
  DeviceConfig config_;
  RingEventBuffer buffer_;
  AdaptiveTouchDetector touch_;
  EncoderAccelerator encoder_;
  ButtonProcessor button_;
  ButtonProcessor knob_{35, 0, 800};
  AdaptiveTransport transport_;
  TelemetryMath telemetry_;
  QuickActionMenu menu_;
  AssistantFsm fsm_;
  InputPanel panel_;
  DisplayManager display_;
  NetworkWorker network_;
  SerialConsole console_;

  // Годинник: момент увімкнення пристрою за часом сервера
  uint64_t bootEpochMs_ = 0;
  bool isClockSynced_ = false;
  uint64_t lastNonce_ = 0;

  // Команда, на підсумок якої чекає користувач, і остання відома команда
  int32_t trackedCommandId_ = 0;
  int32_t lastCommandId_ = -1;
  bool isDecisionSent_ = false;

  QuickActionRequest quickAction_ = {};
  bool isQuickActionRequested_ = false;

  uint32_t bootTag_ = 0;
  uint32_t eventSeq_ = 0;
  int32_t rotationSum_ = 0;
  uint32_t lastRotationMs_ = 0;

  uint32_t lastActivityMs_ = 0;
  uint32_t lastTouchSampleMs_ = 0;
  uint32_t lastTelemetrySampleMs_ = 0;
  uint32_t lastTelemetrySentMs_ = 0;
  TelemetryPayload sentTelemetry_ = {-1.0f};
  uint32_t lastStatePollMs_ = 0;
  bool isSyncRequested_ = true;
  bool isTelemetryRequested_ = true;
  bool wasOnline_ = false;

  char noticeUk_[132] = "";
  char noticeEn_[132] = "";
};

}  // namespace iot
