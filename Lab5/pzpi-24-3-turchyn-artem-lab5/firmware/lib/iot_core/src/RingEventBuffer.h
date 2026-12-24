#pragma once

#include <cstddef>
#include <cstdint>

#include "Types.h"

namespace iot {

/**
 * Кільцевий буфер подій фіксованої ємності для автономної роботи без мережі
 * (FE-17). Події видаляються з буфера лише після підтвердження доставки з боку
 * сервера (ackFront). Підтримує двійкову серіалізацію з контрольною сумою
 * CRC-32 для надійного збереження в NVS.
 */
class RingEventBuffer {
 public:
  static constexpr size_t kCapacity = 32;

  RingEventBuffer();

  /** Додає подію в кінець буфера; при переповненні витісняє найстарішу */
  void push(const DeviceEvent& event);

  /**
   * Копіює до maxCount найстаріших подій у вихідний масив без видалення;
   * повертає фактичну кількість скопійованих подій
   */
  size_t peekBatch(DeviceEvent* outEvents, size_t maxCount) const;

  /** Видаляє count найстаріших подій після підтвердження доставки сервером */
  void ackFront(size_t count);

  /**
   * Замінює час від увімкнення на справжній для подій, які сталися до
   * синхронізації годинника; bootEpochMs — момент увімкнення (мс UNIX)
   */
  void rebaseTimestamps(uint64_t bootEpochMs);

  /** Повністю очищує буфер */
  void clear();

  size_t size() const { return count_; }
  size_t capacity() const { return kCapacity; }
  bool empty() const { return count_ == 0; }
  bool full() const { return count_ == kCapacity; }
  uint32_t droppedCount() const { return droppedCount_; }

  /** Обсяг буфера, потрібний для двійкової серіалізації поточного стану */
  size_t serializedSize() const;

  /** Серіалізує буфер разом із заголовком і CRC-32; повертає кількість байтів */
  size_t serialize(uint8_t* buffer, size_t maxBytes) const;

  /** Відновлює буфер із двійкового знімка; повертає false при порушенні CRC */
  bool deserialize(const uint8_t* data, size_t length);

  /** Обчислює контрольну суму CRC-32 (поліном IEEE 802.3) */
  static uint32_t crc32(const uint8_t* data, size_t length);

 private:
  static constexpr uint32_t kMagic = 0x41414542u;  // "AAEB"
  static constexpr uint16_t kVersion = 2;

  struct PersistedHeader {
    uint32_t magic;
    uint16_t version;
    uint16_t count;
    uint32_t dropped;
    uint32_t payloadCrc32;
  };

  DeviceEvent storage_[kCapacity];
  size_t head_;
  size_t count_;
  uint32_t droppedCount_;
};

}  // namespace iot
