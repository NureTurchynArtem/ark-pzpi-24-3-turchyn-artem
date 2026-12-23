#include <WiFi.h>

#include <algorithm>
#include <cmath>

#include "HelperApp.h"
#include "UtcTime.h"

namespace iot {

namespace {
constexpr uint32_t kTelemetryPeriodMs = 20000;
constexpr uint32_t kTelemetryMinPauseMs = 2000;
constexpr float kBatteryChangePct = 3.0f;
constexpr int kBadRequest = 400;
constexpr int kUnauthorized = 401;
}  // namespace

void HelperApp::exchangeWithServer(uint32_t nowMs) {
  if (const std::unique_ptr<NetworkResult> result = network_.takeResult()) {
    if (result->isOk) {
      transport_.recordSuccess(result->rttMs);
      handleResult(*result, nowMs);
    } else {
      handleFailure(*result, nowMs);
    }
  }

  network_.maintain(config_, nowMs);
  const bool isOnline = network_.isOnline();
  if (isOnline != wasOnline_) {
    wasOnline_ = isOnline;
    isSyncRequested_ = true;
    console_.log(isOnline ? "[МЕРЕЖА] Зв'язок є, адреса %s"
                          : "[МЕРЕЖА] Зв'язку немає (%s), події чекають у NVS",
                 isOnline ? WiFi.localIP().toString().c_str() : "офлайн");
  }

  if (isOnline && !network_.isBusy() && transport_.canRetry(nowMs)) {
    if (std::unique_ptr<NetworkJob> job = createNextJob(nowMs)) {
      network_.submit(std::move(job));
    }
  }
}

std::unique_ptr<NetworkJob> HelperApp::createNextJob(uint32_t nowMs) {
  const float batteryPct = telemetry_.snapshot().batteryPct;
  const uint32_t sinceTelemetryMs = nowMs - lastTelemetrySentMs_;
  const bool isBatteryChanged =
      std::fabs(batteryPct - sentTelemetry_.batteryPct) >= kBatteryChangePct &&
      sinceTelemetryMs >= kTelemetryMinPauseMs;
  const uint32_t pollPeriodMs = transport_.computePollIntervalMs(
      fsm_.state(), nowMs - lastActivityMs_);

  auto job = std::unique_ptr<NetworkJob>(new NetworkJob());
  if (!isClockSynced_) {
    job->type = JobType::SYNC_CLOCK;
  } else if (isQuickActionRequested_) {
    job->type = JobType::RUN_QUICK_ACTION;
    job->quickAction = quickAction_;
  } else if (!buffer_.empty()) {
    job->type = JobType::SEND_EVENTS;
    job->eventCount = buffer_.peekBatch(job->events, NetworkJob::kMaxEvents);
  } else if (isSyncRequested_ || nowMs - lastStatePollMs_ >= pollPeriodMs) {
    job->type = JobType::FETCH_STATE;
    isSyncRequested_ = false;
    lastStatePollMs_ = nowMs;
  } else if (isTelemetryRequested_ || isBatteryChanged ||
             sinceTelemetryMs >= kTelemetryPeriodMs) {
    const TelemetrySnapshot snapshot = telemetry_.snapshot();
    job->type = JobType::SEND_TELEMETRY;
    job->telemetry = {snapshot.batteryPct,
                      snapshot.batteryVoltageMv,
                      snapshot.rssiDbm,
                      snapshot.rssiQuality,
                      nowMs / 1000u,
                      ESP.getFreeHeap(),
                      static_cast<uint32_t>(buffer_.size()),
                      deviceStateName(fsm_.state()),
                      touch_.baseline(),
                      transport_.srttMs()};
    isTelemetryRequested_ = false;
    lastTelemetrySentMs_ = nowMs;
    sentTelemetry_ = job->telemetry;
  } else {
    return nullptr;
  }

  // Лічильник nonce зростає з кожним запитом і після перезавантаження, бо
  // починається з поточного часу в мілісекундах
  lastNonce_ = std::max(lastNonce_ + 1, bootEpochMs_ + nowMs);
  job->config = config_;
  job->bootEpochMs = bootEpochMs_;
  job->nonce = lastNonce_;
  job->timeoutMs = transport_.rtoMs();
  return job;
}

void HelperApp::handleResult(const NetworkResult& result, uint32_t nowMs) {
  switch (result.type) {
    case JobType::SYNC_CLOCK:
      synchronizeClock(result);
      console_.log("[ЧАС] Годинник узгоджено із сервером (RTT %u мс)",
                   static_cast<unsigned>(result.rttMs));
      break;
    case JobType::FETCH_STATE:
      synchronizeClock(result);
      handleServerState(result.state, nowMs);
      break;
    case JobType::SEND_EVENTS:
      buffer_.ackFront(result.sentEvents);
      store_.saveEventBuffer(buffer_);
      isSyncRequested_ = true;
      console_.log(
          "[СЕРВЕР] Прийнято подій: %u, повторів: %u (RTT %u мс, SRTT %.0f)",
          static_cast<unsigned>(result.sentEvents),
          static_cast<unsigned>(result.duplicates),
          static_cast<unsigned>(result.rttMs), transport_.srttMs());
      break;
    case JobType::SEND_TELEMETRY:
      console_.log("[ТЕЛЕМЕТРІЯ] Заряд %.0f %% (%u мВ), Wi-Fi %.0f дБм (%u %%)",
                   sentTelemetry_.batteryPct, sentTelemetry_.batteryVoltageMv,
                   sentTelemetry_.rssiDbm, sentTelemetry_.rssiQuality);
      break;
    case JobType::RUN_QUICK_ACTION:
      isQuickActionRequested_ = false;
      trackedCommandId_ = result.commandId;
      isSyncRequested_ = true;
      break;
  }
}

void HelperApp::handleFailure(const NetworkResult& result, uint32_t nowMs) {
  const float jitter = static_cast<float>(esp_random() % 1000u) / 1000.0f;
  const uint32_t pauseMs = transport_.recordFailure(nowMs, jitter);
  console_.log("[СЕРВЕР] Помилка: %s, повтор через %.1f с",
               result.error.c_str(), pauseMs / 1000.0f);

  if (result.httpStatus == kUnauthorized) {
    // Найімовірніша причина відмови — розбіжність годинників
    isClockSynced_ = false;
  }
  if (result.httpStatus != kBadRequest) {
    return;
  }
  // Некоректні дані сервер не прийме й повторно, тому вони відкидаються
  if (result.type == JobType::SEND_EVENTS) {
    buffer_.ackFront(result.sentEvents);
    store_.saveEventBuffer(buffer_);
  } else if (result.type == JobType::RUN_QUICK_ACTION) {
    isQuickActionRequested_ = false;
    setNotice("Сервер відхилив дію", "Rejected by server");
    fsm_.showResult(ResultKind::ERROR, nowMs);
  }
}

void HelperApp::synchronizeClock(const NetworkResult& result) {
  bootEpochMs_ = estimateBootEpochMs(result.serverTimeMs, result.rttMs,
                                     result.receivedAtMs);
  if (!isClockSynced_) {
    isClockSynced_ = true;
    buffer_.rebaseTimestamps(bootEpochMs_);
    store_.saveEventBuffer(buffer_);
  }
}

void HelperApp::handleServerState(const ServerState& state, uint32_t nowMs) {
  // Налаштування сервера застосовуються лише після їхньої зміни, тому не
  // скасовують того, що користувач пізніше змінив у консолі
  if (state.configVersion != config_.serverConfigVersion) {
    config_ = state.config;
    config_.serverConfigVersion = state.configVersion;
    store_.saveConfig(config_);
    applyConfig();
    console_.log("[НАЛАШТУВАННЯ] Із сервера: hold_ms = %u, brightness = %u",
                 static_cast<unsigned>(config_.holdMs),
                 static_cast<unsigned>(config_.ledBrightness));
  }
  menu_.update(state.quickActions, state.quickActionCount);

  if (state.pending.active) {
    showPendingCommand(state.pending, nowMs);
  } else if (state.hasResolved) {
    showResolvedCommand(state.resolved, nowMs);
  }
}

void HelperApp::showPendingCommand(const PendingCommand& command,
                                   uint32_t nowMs) {
  // Відповідь могла бути сформована до того, як сервер отримав рішення
  if (isDecisionSent_ && !buffer_.empty()) {
    return;
  }
  const PendingCommand& shown = fsm_.pendingCommand();
  const bool isNew = command.id != trackedCommandId_ || !shown.active;
  if (isNew) {
    lastActivityMs_ = nowMs;
    console_.log("[КОМАНДА] №%ld «%s», %s", static_cast<long>(command.id),
                 command.nameUk, command.parameters);
    console_.log("[КОМАНДА] Ризик %.2f -> режим %s", command.riskScore,
                 confirmationModeName(command.mode));
  } else if (command.deviceConfirmed && !shown.deviceConfirmed) {
    console_.log("[КОМАНДА] Утримання зараховано, підтвердьте на телефоні");
  }
  isDecisionSent_ = false;
  trackedCommandId_ = command.id;
  lastCommandId_ = std::max(lastCommandId_, command.id);
  menu_.setEditing(false);
  fsm_.awaitConfirmation(command, nowMs);
}

void HelperApp::showResolvedCommand(const ResolvedCommand& command,
                                    uint32_t nowMs) {
  const bool isTracked = command.id == trackedCommandId_;
  // Команда з низьким ризиком не потребує підтвердження, тому пристрій
  // уперше бачить її вже виконаною
  const bool isNew = lastCommandId_ >= 0 && command.id > lastCommandId_;
  lastCommandId_ = std::max(lastCommandId_, command.id);
  if (!isTracked && !isNew) {
    return;
  }
  trackedCommandId_ = 0;
  isDecisionSent_ = false;
  lastActivityMs_ = nowMs;
  setNotice(command.nameUk, command.nameEn);
  fsm_.showResult(command.outcome, nowMs);

  const char* outcome = "підтверджено";
  if (command.outcome == ResultKind::CANCELLED) {
    outcome = "скасовано";
  } else if (command.outcome == ResultKind::EXPIRED) {
    outcome = "час підтвердження минув";
  } else if (command.outcome == ResultKind::ERROR) {
    outcome = "помилка виконання";
  }
  console_.log("[КОМАНДА] №%ld «%s»: %s", static_cast<long>(command.id),
               command.nameUk, outcome);
}

}  // namespace iot
