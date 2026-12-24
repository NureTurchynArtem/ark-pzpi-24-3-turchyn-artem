#include "ConfigStore.h"

#include <Preferences.h>

#include <cstring>
#include <vector>

#include "ConfigParameters.h"

namespace iot {

bool ConfigStore::loadConfig(DeviceConfig& config) {
  config.setDefaults();
  Preferences prefs;
  if (!prefs.begin(kCfgNamespace, true)) {
    return false;
  }

  PersistedConfig stored{};
  const size_t len = prefs.getBytesLength("cfg");
  const bool ok =
      (len == sizeof(PersistedConfig)) &&
      (prefs.getBytes("cfg", &stored, sizeof(PersistedConfig)) ==
       sizeof(PersistedConfig));
  prefs.end();

  if (!ok || stored.magic != kConfigMagic || stored.version != kConfigVersion) {
    return false;
  }

  const uint32_t expectedCrc = RingEventBuffer::crc32(
      reinterpret_cast<const uint8_t*>(&stored.config), sizeof(DeviceConfig));
  if (stored.crc32 != expectedCrc) {
    return false;
  }

  config = stored.config;
  clampParameters(config);
  return true;
}

bool ConfigStore::saveConfig(const DeviceConfig& config) {
  PersistedConfig stored{};
  stored.magic = kConfigMagic;
  stored.version = kConfigVersion;
  stored.reserved = 0;
  stored.config = config;
  stored.crc32 = RingEventBuffer::crc32(
      reinterpret_cast<const uint8_t*>(&stored.config), sizeof(DeviceConfig));

  Preferences prefs;
  if (!prefs.begin(kCfgNamespace, false)) {
    return false;
  }
  const size_t written = prefs.putBytes("cfg", &stored, sizeof(PersistedConfig));
  prefs.end();
  return written == sizeof(PersistedConfig);
}

bool ConfigStore::factoryReset(DeviceConfig& config) {
  Preferences cfgPrefs;
  if (cfgPrefs.begin(kCfgNamespace, false)) {
    cfgPrefs.clear();
    cfgPrefs.end();
  }
  Preferences bufPrefs;
  if (bufPrefs.begin(kBufNamespace, false)) {
    bufPrefs.clear();
    bufPrefs.end();
  }
  config.setDefaults();
  return saveConfig(config);
}

uint32_t ConfigStore::loadEventSeq() {
  Preferences prefs;
  if (!prefs.begin(kCfgNamespace, true)) {
    return 0;
  }
  const uint32_t seq = prefs.getUInt("seq", 0);
  prefs.end();
  return seq;
}

void ConfigStore::saveEventSeq(uint32_t seq) {
  Preferences prefs;
  if (prefs.begin(kCfgNamespace, false)) {
    prefs.putUInt("seq", seq);
    prefs.end();
  }
}

bool ConfigStore::saveEventBuffer(const RingEventBuffer& buffer) {
  const size_t needed = buffer.serializedSize();
  std::vector<uint8_t> bytes(needed);
  const size_t written = buffer.serialize(bytes.data(), bytes.size());
  if (written == 0) {
    return false;
  }

  Preferences prefs;
  if (!prefs.begin(kBufNamespace, false)) {
    return false;
  }
  const size_t stored = prefs.putBytes("events", bytes.data(), written);
  prefs.end();
  return stored == written;
}

bool ConfigStore::loadEventBuffer(RingEventBuffer& buffer) {
  buffer.clear();
  Preferences prefs;
  if (!prefs.begin(kBufNamespace, true)) {
    return false;
  }
  const size_t len = prefs.getBytesLength("events");
  if (len == 0 || len > 4096) {
    prefs.end();
    return false;
  }
  std::vector<uint8_t> bytes(len);
  const size_t read = prefs.getBytes("events", bytes.data(), len);
  prefs.end();
  if (read != len) {
    return false;
  }
  return buffer.deserialize(bytes.data(), bytes.size());
}

}  // namespace iot
