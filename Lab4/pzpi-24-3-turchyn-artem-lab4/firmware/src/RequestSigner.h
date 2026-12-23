#pragma once

#include <Arduino.h>

#include <cstdint>

namespace iot {

/** Заголовки криптографічного підпису запиту пристрою (HMAC-SHA256) */
struct SignedHeaders {
  String serial;
  String timestamp;
  String nonce;
  String signature;
};

/**
 * Формує криптографічний підпис запитів IoT-клієнта алгоритмом HMAC-SHA256
 * на основі бібліотеки mbedTLS (FE-10, FE-16). Секретний ключ пристрою
 * мережею не передається.
 */
class RequestSigner {
 public:
  /** Обчислює SHA-256 хеш рядка у нижньому шістнадцятковому регістрі */
  static String sha256Hex(const String& payload);

  /** Обчислює HMAC-SHA256(key, payload) у нижньому шістнадцятковому регістрі */
  static String hmacSha256Hex(const String& key, const String& payload);

  /**
   * Формує канонічний рядок METHOD\nPATH\nTIMESTAMP\nNONCE\nSHA256(BODY) та
   * повертає набір заголовків автентифікації
   */
  static SignedHeaders sign(const String& serial,
                            const String& deviceKey,
                            const String& method,
                            const String& path,
                            const String& body,
                            uint64_t epochSec,
                            uint64_t nonce);

 private:
  static String bytesToHex(const uint8_t* data, size_t len);
};

}  // namespace iot
