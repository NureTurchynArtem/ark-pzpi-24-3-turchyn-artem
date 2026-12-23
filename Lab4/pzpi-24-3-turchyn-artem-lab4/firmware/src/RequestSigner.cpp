#include "RequestSigner.h"

#include <mbedtls/md.h>

#include <cstring>
#include <vector>

namespace iot {

String RequestSigner::bytesToHex(const uint8_t* data, size_t len) {
  static constexpr char kHex[] = "0123456789abcdef";
  String out;
  out.reserve(len * 2);
  for (size_t i = 0; i < len; ++i) {
    out += kHex[(data[i] >> 4) & 0x0Fu];
    out += kHex[data[i] & 0x0Fu];
  }
  return out;
}

String RequestSigner::sha256Hex(const String& payload) {
  uint8_t digest[32];
  const mbedtls_md_info_t* mdInfo =
      mbedtls_md_info_from_type(MBEDTLS_MD_SHA256);
  mbedtls_md(mdInfo, reinterpret_cast<const unsigned char*>(payload.c_str()),
             payload.length(), digest);
  return bytesToHex(digest, sizeof(digest));
}

String RequestSigner::hmacSha256Hex(const String& key, const String& payload) {
  // Реалізація HMAC-SHA256 за RFC 2104 поверх mbedtls_md (сумісна з mbedTLS 3/4)
  constexpr size_t kBlockSize = 64;
  constexpr size_t kHashSize = 32;
  const mbedtls_md_info_t* mdInfo =
      mbedtls_md_info_from_type(MBEDTLS_MD_SHA256);

  uint8_t keyBlock[kBlockSize];
  std::memset(keyBlock, 0, sizeof(keyBlock));
  if (key.length() > kBlockSize) {
    mbedtls_md(mdInfo, reinterpret_cast<const unsigned char*>(key.c_str()),
               key.length(), keyBlock);
  } else {
    std::memcpy(keyBlock, key.c_str(), key.length());
  }

  std::vector<uint8_t> inner(kBlockSize + payload.length());
  uint8_t outer[kBlockSize + kHashSize];
  for (size_t i = 0; i < kBlockSize; ++i) {
    inner[i] = keyBlock[i] ^ 0x36u;
    outer[i] = keyBlock[i] ^ 0x5cu;
  }
  if (payload.length() > 0) {
    std::memcpy(inner.data() + kBlockSize, payload.c_str(), payload.length());
  }

  uint8_t innerHash[kHashSize];
  mbedtls_md(mdInfo, inner.data(), inner.size(), innerHash);
  std::memcpy(outer + kBlockSize, innerHash, kHashSize);

  uint8_t mac[kHashSize];
  mbedtls_md(mdInfo, outer, sizeof(outer), mac);
  return bytesToHex(mac, sizeof(mac));
}

SignedHeaders RequestSigner::sign(const String& serial,
                                  const String& deviceKey,
                                  const String& method,
                                  const String& path,
                                  const String& body,
                                  uint64_t epochSec,
                                  uint64_t nonce) {
  const String ts = String(static_cast<unsigned long long>(epochSec));
  const String nonceStr = String(static_cast<unsigned long long>(nonce));
  const String bodyHash = sha256Hex(body);

  String canonical;
  canonical.reserve(method.length() + path.length() + ts.length() +
                    nonceStr.length() + bodyHash.length() + 4);
  canonical += method;
  canonical += '\n';
  canonical += path;
  canonical += '\n';
  canonical += ts;
  canonical += '\n';
  canonical += nonceStr;
  canonical += '\n';
  canonical += bodyHash;

  SignedHeaders headers;
  headers.serial = serial;
  headers.timestamp = ts;
  headers.nonce = nonceStr;
  headers.signature = hmacSha256Hex(deviceKey, canonical);
  return headers;
}

}  // namespace iot
