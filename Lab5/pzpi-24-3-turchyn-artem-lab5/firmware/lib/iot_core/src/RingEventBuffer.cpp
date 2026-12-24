#include "RingEventBuffer.h"

#include <cstring>

namespace iot {

RingEventBuffer::RingEventBuffer() : head_(0), count_(0), droppedCount_(0) {
  std::memset(storage_, 0, sizeof(storage_));
}

void RingEventBuffer::push(const DeviceEvent& event) {
  if (count_ == kCapacity) {
    // При переповненні витісняємо найстарішу подію, зберігаючи найсвіжіші
    storage_[head_] = event;
    head_ = (head_ + 1) % kCapacity;
    droppedCount_ += 1;
    return;
  }
  const size_t tail = (head_ + count_) % kCapacity;
  storage_[tail] = event;
  count_ += 1;
}

size_t RingEventBuffer::peekBatch(DeviceEvent* outEvents, size_t maxCount) const {
  if (!outEvents || maxCount == 0 || count_ == 0) {
    return 0;
  }
  const size_t n = (count_ < maxCount) ? count_ : maxCount;
  for (size_t i = 0; i < n; ++i) {
    outEvents[i] = storage_[(head_ + i) % kCapacity];
  }
  return n;
}

void RingEventBuffer::ackFront(size_t count) {
  if (count >= count_) {
    head_ = 0;
    count_ = 0;
    return;
  }
  head_ = (head_ + count) % kCapacity;
  count_ -= count;
}

void RingEventBuffer::rebaseTimestamps(uint64_t bootEpochMs) {
  for (size_t i = 0; i < count_; ++i) {
    DeviceEvent& event = storage_[(head_ + i) % kCapacity];
    if (!event.isClockSynced) {
      event.occurredAtMs += bootEpochMs;
      event.isClockSynced = true;
    }
  }
}

void RingEventBuffer::clear() {
  head_ = 0;
  count_ = 0;
  droppedCount_ = 0;
}

uint32_t RingEventBuffer::crc32(const uint8_t* data, size_t length) {
  uint32_t crc = 0xFFFFFFFFu;
  for (size_t i = 0; i < length; ++i) {
    crc ^= data[i];
    for (int bit = 0; bit < 8; ++bit) {
      const uint32_t mask = -(crc & 1u);
      crc = (crc >> 1) ^ (0xEDB88320u & mask);
    }
  }
  return ~crc;
}

size_t RingEventBuffer::serializedSize() const {
  return sizeof(PersistedHeader) + count_ * sizeof(DeviceEvent);
}

size_t RingEventBuffer::serialize(uint8_t* buffer, size_t maxBytes) const {
  const size_t needed = serializedSize();
  if (!buffer || maxBytes < needed) {
    return 0;
  }

  uint8_t* payloadStart = buffer + sizeof(PersistedHeader);
  for (size_t i = 0; i < count_; ++i) {
    std::memcpy(payloadStart + i * sizeof(DeviceEvent),
                &storage_[(head_ + i) % kCapacity],
                sizeof(DeviceEvent));
  }

  const size_t payloadBytes = count_ * sizeof(DeviceEvent);
  PersistedHeader header{};
  header.magic = kMagic;
  header.version = kVersion;
  header.count = static_cast<uint16_t>(count_);
  header.dropped = droppedCount_;
  header.payloadCrc32 = crc32(payloadStart, payloadBytes);

  std::memcpy(buffer, &header, sizeof(PersistedHeader));
  return needed;
}

bool RingEventBuffer::deserialize(const uint8_t* data, size_t length) {
  if (!data || length < sizeof(PersistedHeader)) {
    return false;
  }

  PersistedHeader header{};
  std::memcpy(&header, data, sizeof(PersistedHeader));
  if (header.magic != kMagic || header.version != kVersion ||
      header.count > kCapacity) {
    return false;
  }

  const size_t expectedLength =
      sizeof(PersistedHeader) + static_cast<size_t>(header.count) * sizeof(DeviceEvent);
  if (length != expectedLength) {
    return false;
  }

  const uint8_t* payloadStart = data + sizeof(PersistedHeader);
  const size_t payloadBytes = static_cast<size_t>(header.count) * sizeof(DeviceEvent);
  if (crc32(payloadStart, payloadBytes) != header.payloadCrc32) {
    return false;
  }

  clear();
  for (size_t i = 0; i < header.count; ++i) {
    std::memcpy(&storage_[i],
                payloadStart + i * sizeof(DeviceEvent),
                sizeof(DeviceEvent));
    if (!storage_[i].isClockSynced) {
      // Подія сталася до перезавантаження: найближчий відомий час — увімкнення
      storage_[i].occurredAtMs = 0;
    }
  }
  head_ = 0;
  count_ = header.count;
  droppedCount_ = header.dropped;
  return true;
}

}  // namespace iot
