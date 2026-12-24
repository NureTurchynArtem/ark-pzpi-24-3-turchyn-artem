#pragma once

#include <cstddef>
#include <cstdint>

namespace iot {

/**
 * Розбирає час у форматі ISO 8601 UTC (2026-12-23T16:18:41.928Z) і повертає
 * кількість мілісекунд від початку епохи UNIX або 0, якщо формат некоректний
 */
uint64_t parseIso8601Utc(const char* text);

/** Записує час (мс епохи UNIX) у форматі ISO 8601 UTC */
void formatIso8601Utc(uint64_t epochMs, char* out, size_t size);

/**
 * Обчислює момент увімкнення пристрою за часом сервера (мс епохи UNIX).
 * Відповідь ішла мережею приблизно половину часу обміну, тому поточний час
 * оцінюється як serverMs + rttMs / 2 (алгоритм Крістіана).
 */
uint64_t estimateBootEpochMs(uint64_t serverMs, uint32_t rttMs, uint32_t uptimeMs);

}  // namespace iot
