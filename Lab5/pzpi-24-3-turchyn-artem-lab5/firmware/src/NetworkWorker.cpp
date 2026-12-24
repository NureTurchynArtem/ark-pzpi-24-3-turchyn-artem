#include "NetworkWorker.h"

#include <WiFi.h>

namespace iot {

namespace {
constexpr uint32_t kReconnectPeriodMs = 15000;
constexpr uint32_t kTaskStackBytes = 12288;  // Достатньо для з'єднання TLS
constexpr UBaseType_t kTaskPriority = 1;
constexpr BaseType_t kNetworkCore = 0;  // Основний цикл працює на ядрі 1
}  // namespace

void NetworkWorker::begin() {
  jobs_ = xQueueCreate(1, sizeof(NetworkJob*));
  results_ = xQueueCreate(1, sizeof(NetworkResult*));
  xTaskCreatePinnedToCore(runTask, "network", kTaskStackBytes, this,
                          kTaskPriority, nullptr, kNetworkCore);
}

void NetworkWorker::connect(const DeviceConfig& config) {
  lastConnectAtMs_ = millis();
  WiFi.mode(WIFI_STA);
  WiFi.disconnect();
  WiFi.begin(config.wifiSsid,
             config.wifiPassword[0] != '\0' ? config.wifiPassword : nullptr);
}

void NetworkWorker::maintain(const DeviceConfig& config, uint32_t nowMs) {
  if (WiFi.status() != WL_CONNECTED &&
      nowMs - lastConnectAtMs_ >= kReconnectPeriodMs) {
    connect(config);
  }
}

bool NetworkWorker::isOnline() const {
  return !isOffline_ && WiFi.status() == WL_CONNECTED;
}

void NetworkWorker::submit(std::unique_ptr<NetworkJob> job) {
  NetworkJob* raw = job.release();
  isBusy_ = true;
  xQueueSend(jobs_, &raw, portMAX_DELAY);
}

std::unique_ptr<NetworkResult> NetworkWorker::takeResult() {
  NetworkResult* raw = nullptr;
  if (xQueueReceive(results_, &raw, 0) != pdTRUE) {
    return nullptr;
  }
  isBusy_ = false;
  return std::unique_ptr<NetworkResult>(raw);
}

void NetworkWorker::runTask(void* self) {
  auto* worker = static_cast<NetworkWorker*>(self);
  for (;;) {
    NetworkJob* rawJob = nullptr;
    xQueueReceive(worker->jobs_, &rawJob, portMAX_DELAY);
    const std::unique_ptr<NetworkJob> job(rawJob);
    auto* result = new NetworkResult();
    worker->api_.execute(*job, *result);
    xQueueSend(worker->results_, &result, portMAX_DELAY);
  }
}

}  // namespace iot
