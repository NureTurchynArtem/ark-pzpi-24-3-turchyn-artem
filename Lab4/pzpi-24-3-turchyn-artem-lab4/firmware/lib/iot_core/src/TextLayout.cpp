#include "TextLayout.h"

#include <cmath>
#include <cstdio>
#include <cstring>

namespace iot {

namespace {

/** Назва одиниці вимірювання обома мовами */
struct UnitName {
  const char* code;
  const char* uk;
  const char* en;
};

constexpr UnitName kUnits[] = {
    {"pcs", "шт", "pcs"}, {"min", "хв", "min"}, {"kg", "кг", "kg"},
    {"g", "г", "g"},      {"l", "л", "l"},      {"km", "км", "km"},
};

/** Чи є байт продовженням багатобайтового символу UTF-8 */
bool isContinuation(char byte) {
  return (static_cast<unsigned char>(byte) & 0xC0u) == 0x80u;
}

/** Кількість байтів, які займають перші count символів тексту */
size_t bytesOfCharacters(const char* text, size_t count) {
  size_t bytes = 0;
  while (text[bytes] != '\0') {
    if (!isContinuation(text[bytes])) {
      if (count == 0) {
        break;
      }
      count -= 1;
    }
    bytes += 1;
  }
  return bytes;
}

/** Копіює перші bytes байтів тексту та завершує рядок */
void copyBytes(char* out, size_t size, const char* text, size_t bytes) {
  const size_t length = (bytes < size) ? bytes : size - 1;
  std::memcpy(out, text, length);
  out[length] = '\0';
}

}  // namespace

void copyText(char* out, size_t size, const char* text) {
  size_t length = std::strlen(text);
  if (length >= size) {
    length = size - 1;
    while (length > 0 && isContinuation(text[length])) {
      length -= 1;
    }
  }
  std::memcpy(out, text, length);
  out[length] = '\0';
}

size_t countCharacters(const char* text) {
  size_t count = 0;
  for (; *text != '\0'; ++text) {
    count += isContinuation(*text) ? 0 : 1;
  }
  return count;
}

void wrapText(const char* text, size_t maxCharacters, char* first,
              char* second, size_t size) {
  second[0] = '\0';
  if (countCharacters(text) <= maxCharacters) {
    copyText(first, size, text);
    return;
  }
  // Останній пробіл, після якого перший рядок ще не перевищує ширину екрана
  const size_t limit = bytesOfCharacters(text, maxCharacters + 1);
  size_t split = limit;
  while (split > 0 && text[split - 1] != ' ') {
    split -= 1;
  }
  const bool hasSpace = split > 0;
  if (!hasSpace) {
    split = bytesOfCharacters(text, maxCharacters);
  }
  copyBytes(first, size, text, hasSpace ? split - 1 : split);

  const char* rest = text + split;
  if (countCharacters(rest) <= maxCharacters) {
    copyText(second, size, rest);
    return;
  }
  copyBytes(second, size - 2, rest, bytesOfCharacters(rest, maxCharacters - 2));
  std::strcat(second, "..");
}

const char* unitLabel(const char* unit, Language language) {
  for (const UnitName& name : kUnits) {
    if (std::strcmp(name.code, unit) == 0) {
      return language == Language::UK ? name.uk : name.en;
    }
  }
  return unit;
}

void formatValue(float value, float step, const char* unit, Language language,
                 char* out, size_t size) {
  const int decimals = (step < 1.0f) ? 1 : 0;
  const char* label = unitLabel(unit, language);
  std::snprintf(out, size, "%.*f%s%s", decimals, static_cast<double>(value),
                label[0] != '\0' ? " " : "", label);
}

}  // namespace iot
