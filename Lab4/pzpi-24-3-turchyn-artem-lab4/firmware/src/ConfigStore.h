#pragma once

#include <cstdint>

#include "RingEventBuffer.h"
#include "Types.h"

namespace iot {

/**
 * Сховище налаштувань, лічильників та кільцевого буфера подій в
 * енергонезалежній пам’яті ESP32 NVS (FE-17, FE-18).
 */
class ConfigStore {
 public:
  /** Завантажує налаштування з NVS або ініціалізує заводські значення */
  bool loadConfig(DeviceConfig& config);

  /** Зберігає валідовані налаштування в NVS */
  bool saveConfig(const DeviceConfig& config);

  /** Відновлює заводські налаштування та очищує збережений буфер подій */
  bool factoryReset(DeviceConfig& config);

  /** Завантажує та зберігає порядковий номер останньої події */
  uint32_t loadEventSeq();
  void saveEventSeq(uint32_t seq);

  /** Зберігає та відновлює кільцевий буфер подій із перевіркою CRC-32 */
  bool saveEventBuffer(const RingEventBuffer& buffer);
  bool loadEventBuffer(RingEventBuffer& buffer);

 private:
  static constexpr const char* kCfgNamespace = "aa_cfg";
  static constexpr const char* kBufNamespace = "aa_buf";
  static constexpr uint32_t kConfigMagic = 0x41414346u;  // "AACF"
  static constexpr uint16_t kConfigVersion = 2;

  struct PersistedConfig {
    uint32_t magic;
    uint16_t version;
    uint16_t reserved;
    uint32_t crc32;
    DeviceConfig config;
  };
};

}  // namespace iot
