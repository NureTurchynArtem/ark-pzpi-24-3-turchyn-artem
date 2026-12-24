#pragma once

#include <cstddef>

#include "Types.h"

namespace iot {

/**
 * Копіює текст UTF-8 у буфер обмеженого розміру, не розриваючи багатобайтовий
 * символ на межі буфера
 */
void copyText(char* out, size_t size, const char* text);

template <size_t N>
void copyText(char (&out)[N], const char* text) {
  copyText(out, N, text);
}

/** Кількість символів (а не байтів) у тексті UTF-8 */
size_t countCharacters(const char* text);

/**
 * Розкладає текст на два рядки по maxCharacters символів, переносячи цілі
 * слова; якщо текст не вміщується, другий рядок закінчується крапками
 */
void wrapText(const char* text, size_t maxCharacters, char* first,
              char* second, size_t size);

/** Скорочена назва одиниці вимірювання мовою інтерфейсу (pcs → «шт») */
const char* unitLabel(const char* unit, Language language);

/** Записує значення з одиницею; дробова частина потрібна лише для кроку < 1 */
void formatValue(float value, float step, const char* unit, Language language,
                 char* out, size_t size);

}  // namespace iot
