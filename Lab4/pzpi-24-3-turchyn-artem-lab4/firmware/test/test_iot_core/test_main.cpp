#include <unity.h>

#include <cmath>
#include <cstdio>
#include <cstring>

#include "AdaptiveTouchDetector.h"
#include "AdaptiveTransport.h"
#include "AssistantFsm.h"
#include "ButtonProcessor.h"
#include "ConfigParameters.h"
#include "EncoderAccelerator.h"
#include "QuickActionMenu.h"
#include "RingEventBuffer.h"
#include "TelemetryMath.h"
#include "TextLayout.h"
#include "Types.h"
#include "UtcTime.h"

using namespace iot;

namespace {

DeviceEvent makeEvent(uint32_t seq, EventType type, int32_t commandId = 0) {
  DeviceEvent ev{};
  std::snprintf(ev.eventUid, sizeof(ev.eventUid), "HB-0001-%06u", seq);
  ev.seq = seq;
  ev.type = type;
  ev.hasValue = (type == EventType::TOUCH_HOLD || type == EventType::ENCODER_TURN);
  ev.value = (type == EventType::TOUCH_HOLD) ? 1700 : 2;
  ev.hasCommandId = (commandId > 0);
  ev.commandId = commandId;
  ev.occurredAtMs = 1766000000000ull + seq;
  ev.isClockSynced = true;
  return ev;
}

/** Калібрування базової лінії та розпізнавання короткого дотику (TOUCH_TAP) */
void test_touch_calibration_and_tap() {
  AdaptiveTouchDetector detector(4.5f, 0.6f, 1500, 0.05f, 60.0f);
  uint32_t t = 0;

  // 25 спокійних відліків близько 200 формують базову лінію
  for (int i = 0; i < 25; ++i) {
    TouchReading r = detector.update(200.0f + static_cast<float>(i % 3), t);
    TEST_ASSERT_EQUAL_UINT8(static_cast<uint8_t>(TouchGesture::NONE),
                            static_cast<uint8_t>(r.gesture));
    t += 20;
  }
  TEST_ASSERT_TRUE(detector.isCalibrated());
  TEST_ASSERT_FLOAT_WITHIN(5.0f, 201.0f, detector.baseline());

  // Стрибок сигналу до 1200 (z > 16) протягом 240 мс -> TOUCH_TAP
  detector.update(1200.0f, t);
  t += 20;
  TouchReading entered = detector.update(1200.0f, t);
  TEST_ASSERT_TRUE(entered.isTouched);
  TEST_ASSERT_TRUE(entered.zScore > 10.0f);

  // Базова лінія заморожена під час дотику
  const float frozenBase = detector.baseline();
  t += 200;
  detector.update(1300.0f, t);
  TEST_ASSERT_FLOAT_WITHIN(0.01f, frozenBase, detector.baseline());

  // Повернення до базового рівня (2 відліки нижче порогу гістерезису)
  t += 20;
  detector.update(210.0f, t);
  t += 20;
  TouchReading released = detector.update(205.0f, t);
  TEST_ASSERT_FALSE(released.isTouched);
  TEST_ASSERT_EQUAL_UINT8(static_cast<uint8_t>(TouchGesture::TAP),
                          static_cast<uint8_t>(released.gesture));
  TEST_ASSERT_TRUE(released.durationMs >= 200 && released.durationMs < 1500);
}

/** Виявлення утримання (TOUCH_HOLD) без хибного TAP після відпускання */
void test_touch_hold_and_hysteresis() {
  AdaptiveTouchDetector detector(4.5f, 0.6f, 1500, 0.05f, 60.0f);
  uint32_t t = 0;
  for (int i = 0; i < 25; ++i) {
    detector.update(100.0f, t);
    t += 20;
  }

  // Вхід у дотик (поріг входу = 100 + 4.5 * 60 = 370)
  detector.update(1000.0f, t);
  t += 20;
  detector.update(1000.0f, t);
  TEST_ASSERT_TRUE(detector.isTouched());

  // Проміжне значення 310 (z = 3.5): нижче z_on=4.5, але вище z_off=2.7 -> гістерезис тримає дотик
  t += 700;
  TouchReading mid = detector.update(310.0f, t);
  TEST_ASSERT_TRUE(mid.isTouched);
  TEST_ASSERT_EQUAL_UINT8(static_cast<uint8_t>(TouchGesture::NONE),
                          static_cast<uint8_t>(mid.gesture));

  // Досягнення порогу holdMs = 1500 мс -> TOUCH_HOLD
  t += 900;
  TouchReading held = detector.update(900.0f, t);
  TEST_ASSERT_EQUAL_UINT8(static_cast<uint8_t>(TouchGesture::HOLD),
                          static_cast<uint8_t>(held.gesture));
  TEST_ASSERT_TRUE(held.durationMs >= 1500);

  // Подальше відпускання не генерує повторного TAP
  t += 20;
  detector.update(100.0f, t);
  t += 20;
  TouchReading afterRelease = detector.update(100.0f, t);
  TEST_ASSERT_FALSE(afterRelease.isTouched);
  TEST_ASSERT_EQUAL_UINT8(static_cast<uint8_t>(TouchGesture::NONE),
                          static_cast<uint8_t>(afterRelease.gesture));
}

/** Нелінійне прискорення енкодера та його скидання зі зміною напрямку */
void test_encoder_acceleration() {
  EncoderAccelerator enc(1, 1.5f, 8);

  // Повільне обертання (300 мс між клацаннями) -> точний крок +1
  enc.step(1, 1000);
  const EncoderStepResult slow = enc.step(1, 1300);
  TEST_ASSERT_EQUAL_INT32(1, slow.delta);

  // 125 мс: 1 + floor(1,5 * (250 / 125 - 1)^1,35) = 2
  const EncoderStepResult medium = enc.step(1, 1425);
  TEST_ASSERT_EQUAL_INT32(2, medium.delta);
  // 50 мс: 1 + floor(1,5 * 4^1,35) = 10 -> обмеження множником 8
  const EncoderStepResult fast = enc.step(1, 1475);
  TEST_ASSERT_EQUAL_INT32(8, fast.delta);

  // Брязкіт (< 4 мс) відхиляється
  TEST_ASSERT_FALSE(enc.step(1, 1477).accepted);

  // Зміна напрямку скидає прискорення
  const EncoderStepResult reversed = enc.step(-1, 1525);
  TEST_ASSERT_EQUAL_INT32(-1, reversed.delta);
}

/** Обробка кнопки: антибрязкіт, коротке, подвійне та довге натискання */
void test_button_short_double_long() {
  ButtonProcessor btn(35, 320, 800);

  // Короткий брязкіт (15 мс) ігнорується
  TEST_ASSERT_EQUAL_UINT8(0, static_cast<uint8_t>(btn.update(true, 10)));
  TEST_ASSERT_EQUAL_UINT8(0, static_cast<uint8_t>(btn.update(false, 25)));
  TEST_ASSERT_EQUAL_UINT8(0, static_cast<uint8_t>(btn.update(false, 400)));

  // Одиночне коротке натискання
  btn.update(true, 500);
  btn.update(true, 540);
  btn.update(false, 600);
  btn.update(false, 640);
  TEST_ASSERT_EQUAL_UINT8(static_cast<uint8_t>(ButtonAction::SHORT_PRESS),
                          static_cast<uint8_t>(btn.update(false, 970)));

  // Подвійне натискання у межах 320 мс
  btn.update(true, 1200);
  btn.update(true, 1240);
  btn.update(false, 1280);
  btn.update(false, 1320);
  btn.update(true, 1400);
  btn.update(true, 1440);
  btn.update(false, 1480);
  TEST_ASSERT_EQUAL_UINT8(static_cast<uint8_t>(ButtonAction::DOUBLE_PRESS),
                          static_cast<uint8_t>(btn.update(false, 1520)));

  // Довге утримання >= 800 мс
  btn.update(true, 2000);
  btn.update(true, 2040);
  TEST_ASSERT_EQUAL_UINT8(static_cast<uint8_t>(ButtonAction::LONG_PRESS),
                          static_cast<uint8_t>(btn.update(true, 2850)));
  btn.update(false, 2900);
  TEST_ASSERT_EQUAL_UINT8(static_cast<uint8_t>(ButtonAction::NONE),
                          static_cast<uint8_t>(btn.update(false, 3300)));
}

/** Оцінка RTT за RFC 6298, backoff з джитером і адаптивне опитування */
void test_adaptive_transport_rfc6298() {
  AdaptiveTransport tr(2500, 8000, 60);

  // Перше вимірювання RTT = 800 мс -> SRTT = 800, RTTVAR = 400, RTO = clamp(2400) = 2500
  tr.recordSuccess(800);
  TEST_ASSERT_FLOAT_WITHIN(0.1f, 800.0f, tr.srttMs());
  TEST_ASSERT_FLOAT_WITHIN(0.1f, 400.0f, tr.rttVarMs());
  TEST_ASSERT_EQUAL_UINT32(2500, tr.rtoMs());

  // Стрибок RTT = 2000 мс -> SRTT = 950, RTTVAR = 600, RTO = 3350
  tr.recordSuccess(2000);
  TEST_ASSERT_FLOAT_WITHIN(0.5f, 950.0f, tr.srttMs());
  TEST_ASSERT_FLOAT_WITHIN(0.5f, 600.0f, tr.rttVarMs());
  TEST_ASSERT_EQUAL_UINT32(3350, tr.rtoMs());

  // Експоненційна затримка повторів при збоях
  const uint32_t d1 = tr.recordFailure(10000, 1.0f);  // 1500 * 1.0 = 1500
  const uint32_t d2 = tr.recordFailure(12000, 1.0f);  // 3000 * 1.0 = 3000
  const uint32_t d3 = tr.recordFailure(16000, 0.0f);  // 6000 * 0.5 = 3000
  TEST_ASSERT_EQUAL_UINT32(1500, d1);
  TEST_ASSERT_EQUAL_UINT32(3000, d2);
  TEST_ASSERT_EQUAL_UINT32(3000, d3);
  TEST_ASSERT_FALSE(tr.canRetry(17000));
  TEST_ASSERT_TRUE(tr.canRetry(19001));

  // Адаптивне опитування та енергозбереження
  TEST_ASSERT_EQUAL_UINT32(
      2500, tr.computePollIntervalMs(DeviceState::AWAITING_CONFIRMATION, 50000));
  TEST_ASSERT_EQUAL_UINT32(2500, tr.computePollIntervalMs(DeviceState::IDLE, 0));
  TEST_ASSERT_EQUAL_UINT32(5250, tr.computePollIntervalMs(DeviceState::IDLE, 30000));
  TEST_ASSERT_TRUE(tr.isLowPowerMode(DeviceState::IDLE, 65000));
  TEST_ASSERT_EQUAL_UINT32(16000, tr.computePollIntervalMs(DeviceState::IDLE, 65000));
}

/** Кусково-лінійна оцінка заряду Li-Ion батареї та згладжування RSSI */
void test_telemetry_math_battery_and_rssi() {
  // Крайні й проміжні точки кривої розряду Li-Ion
  TEST_ASSERT_FLOAT_WITHIN(0.01f, 0.0f, TelemetryMath::voltageToSocPercent(2950.0f));
  TEST_ASSERT_FLOAT_WITHIN(0.01f, 40.0f, TelemetryMath::voltageToSocPercent(3700.0f));
  TEST_ASSERT_FLOAT_WITHIN(0.1f, 46.0f, TelemetryMath::voltageToSocPercent(3725.0f));
  TEST_ASSERT_FLOAT_WITHIN(0.01f, 100.0f, TelemetryMath::voltageToSocPercent(4250.0f));

  // Нормування RSSI [-95; -45] -> [0; 100]
  TEST_ASSERT_EQUAL_UINT8(0, TelemetryMath::rssiToQualityPercent(-100.0f));
  TEST_ASSERT_EQUAL_UINT8(50, TelemetryMath::rssiToQualityPercent(-70.0f));
  TEST_ASSERT_EQUAL_UINT8(100, TelemetryMath::rssiToQualityPercent(-40.0f));

  // Згладжування EWMA для АЦП і RSSI
  TelemetryMath math(0.2f, 0.25f);
  const float p1 = math.updateBatteryFromAdc(4095);  // 4200 мВ -> 100%
  TEST_ASSERT_FLOAT_WITHIN(0.1f, 100.0f, p1);
  // Одиничний провал АЦП не обвалює заряд миттєво завдяки EWMA
  const float p2 = math.updateBatteryFromAdc(0);
  TEST_ASSERT_TRUE(p2 > 75.0f && p2 < 95.0f);

  math.updateRssi(-60);
  const uint8_t q2 = math.updateRssi(-80);  // -65 дБм -> 60%
  TEST_ASSERT_EQUAL_UINT8(60, q2);
}

/** Кільцевий буфер: FIFO, ackFront, переповнення та CRC-32 серіалізація */
void test_ring_buffer_and_crc32() {
  RingEventBuffer buf;
  for (uint32_t i = 1; i <= 35; ++i) {
    buf.push(makeEvent(i, EventType::BUTTON_SHORT));
  }
  // 35 подій у буфері на 32 -> 3 найстаріші витіснено, перша збережена seq=4
  TEST_ASSERT_EQUAL_UINT32(32, buf.size());
  TEST_ASSERT_EQUAL_UINT32(3, buf.droppedCount());

  DeviceEvent batch[4];
  const size_t n = buf.peekBatch(batch, 4);
  TEST_ASSERT_EQUAL_UINT32(4, n);
  TEST_ASSERT_EQUAL_UINT32(4, batch[0].seq);
  TEST_ASSERT_EQUAL_UINT32(7, batch[3].seq);

  // peekBatch не видаляє події до виклику ackFront
  TEST_ASSERT_EQUAL_UINT32(32, buf.size());
  buf.ackFront(4);
  TEST_ASSERT_EQUAL_UINT32(28, buf.size());

  // Серіалізація та відновлення з перевіркою CRC-32
  uint8_t raw[4096];
  const size_t written = buf.serialize(raw, sizeof(raw));
  TEST_ASSERT_TRUE(written > 0);

  RingEventBuffer restored;
  TEST_ASSERT_TRUE(restored.deserialize(raw, written));
  TEST_ASSERT_EQUAL_UINT32(28, restored.size());
  TEST_ASSERT_EQUAL_UINT32(3, restored.droppedCount());
  DeviceEvent first{};
  restored.peekBatch(&first, 1);
  TEST_ASSERT_EQUAL_UINT32(8, first.seq);

  // Пошкоджений байт виявляється контрольною сумою CRC-32
  raw[written - 1] ^= 0xFF;
  RingEventBuffer broken;
  TEST_ASSERT_FALSE(broken.deserialize(raw, written));
}

/** Події до синхронізації годинника отримують справжній час */
void test_event_timestamps_rebase() {
  constexpr uint64_t kBootMs = 1766000000000ull;
  RingEventBuffer buf;
  DeviceEvent early = makeEvent(1, EventType::BUTTON_SHORT);
  early.occurredAtMs = 2500;
  early.isClockSynced = false;
  buf.push(early);
  buf.push(makeEvent(2, EventType::TOUCH_TAP));

  RingEventBuffer afterReboot;
  uint8_t raw[1024];
  TEST_ASSERT_TRUE(afterReboot.deserialize(raw, buf.serialize(raw, sizeof(raw))));

  buf.rebaseTimestamps(kBootMs);
  DeviceEvent items[2];
  buf.peekBatch(items, 2);
  TEST_ASSERT_TRUE(items[0].isClockSynced);
  TEST_ASSERT_TRUE(items[0].occurredAtMs == kBootMs + 2500);
  TEST_ASSERT_TRUE(items[1].occurredAtMs == kBootMs + 2);

  // Для події до перезавантаження відомий лише момент нового увімкнення
  afterReboot.rebaseTimestamps(kBootMs);
  afterReboot.peekBatch(items, 1);
  TEST_ASSERT_TRUE(items[0].occurredAtMs == kBootMs);
}

/** Розбір, запис і оцінка часу сервера */
void test_utc_time() {
  const uint64_t epochMs = parseIso8601Utc("2026-12-23T16:18:41.928Z");
  TEST_ASSERT_TRUE(epochMs == 1798042721928ull);
  TEST_ASSERT_TRUE(parseIso8601Utc("2024-02-29T00:00:00.000Z") ==
                   1709164800000ull);
  TEST_ASSERT_TRUE(parseIso8601Utc("not a date") == 0);

  char text[32];
  formatIso8601Utc(epochMs, text, sizeof(text));
  TEST_ASSERT_EQUAL_STRING("2026-12-23T16:18:41.928Z", text);

  // Відповідь за 200 мс: час сервера + 100 мс - 5 с роботи пристрою
  TEST_ASSERT_TRUE(estimateBootEpochMs(epochMs, 200, 5000) == epochMs - 4900);
}

/** Повний цикл автомата та справжні підсумки команди */
void test_assistant_fsm_lifecycle() {
  AssistantFsm fsm;
  fsm.configure(5000);
  TEST_ASSERT_TRUE(fsm.state() == DeviceState::IDLE);

  // Запит не надійшов -> помилка -> очікування
  TEST_ASSERT_TRUE(fsm.startRecording(1000));
  TEST_ASSERT_EQUAL_UINT32(4000, fsm.remainingRecordingMs(2000));
  // Повторне натискання починає відлік спочатку
  TEST_ASSERT_TRUE(fsm.startRecording(3000));
  TEST_ASSERT_FALSE(fsm.tick(6100));
  TEST_ASSERT_TRUE(fsm.tick(8100));
  TEST_ASSERT_TRUE(fsm.resultKind() == ResultKind::ERROR);
  TEST_ASSERT_TRUE(fsm.tick(12200));
  TEST_ASSERT_TRUE(fsm.state() == DeviceState::IDLE);

  // Блимання пришвидшується, коли залишається мало часу
  PendingCommand cmd{};
  cmd.id = 42;
  cmd.mode = ConfirmationMode::TAP;
  cmd.remainingSec = 30;
  fsm.awaitConfirmation(cmd, 20000);
  const LedIndication early = fsm.indication(21000, true);
  const LedIndication urgent = fsm.indication(42000, true);
  TEST_ASSERT_TRUE(urgent.blinkPeriodMs < early.blinkPeriodMs);
  TEST_ASSERT_FALSE(fsm.startRecording(21000));

  // Дотик -> виконання -> підтверджено (зелений)
  fsm.startExecuting(42500);
  fsm.showResult(ResultKind::CONFIRMED, 42800);
  TEST_ASSERT_EQUAL_UINT8(230, fsm.indication(43000, true).g);
  TEST_ASSERT_FALSE(fsm.pendingCommand().active);

  // Без дотику час підтвердження минає, і це не показується як успіх
  fsm.awaitConfirmation(cmd, 50000);
  TEST_ASSERT_TRUE(fsm.tick(80000));
  TEST_ASSERT_TRUE(fsm.resultKind() == ResultKind::EXPIRED);
  TEST_ASSERT_EQUAL_UINT8(0, fsm.indication(80100, true).g);
}

/** Перевірка параметрів консолі: межі, типи та незмінність після помилки */
void test_config_parameters() {
  DeviceConfig cfg;
  cfg.setDefaults();
  TEST_ASSERT_TRUE(setParameter(cfg, "hold_ms", "2000") == SetStatus::OK);
  TEST_ASSERT_EQUAL_UINT32(2000, cfg.holdMs);
  TEST_ASSERT_TRUE(setParameter(cfg, "touch_z", "5.5") == SetStatus::OK);
  TEST_ASSERT_FLOAT_WITHIN(0.01f, 5.5f, cfg.touchZThreshold);
  TEST_ASSERT_TRUE(setParameter(cfg, "lang", "en") == SetStatus::OK);

  TEST_ASSERT_TRUE(setParameter(cfg, "brightness", "300") ==
                   SetStatus::OUT_OF_RANGE);
  TEST_ASSERT_TRUE(setParameter(cfg, "brightness", "abc") ==
                   SetStatus::NOT_A_NUMBER);
  TEST_ASSERT_TRUE(setParameter(cfg, "brightness", "50x") ==
                   SetStatus::NOT_A_NUMBER);
  TEST_ASSERT_EQUAL_UINT32(180, cfg.ledBrightness);
  TEST_ASSERT_TRUE(setParameter(cfg, "lang", "fr") == SetStatus::INVALID_TEXT);
  TEST_ASSERT_TRUE(setParameter(cfg, "server", "localhost") ==
                   SetStatus::INVALID_TEXT);
  TEST_ASSERT_TRUE(setParameter(cfg, "speed", "1") == SetStatus::UNKNOWN_KEY);

  cfg.encoderStep = 99;
  cfg.pollActiveMs = 9000;
  cfg.pollIdleMs = 2000;
  clampParameters(cfg);
  TEST_ASSERT_EQUAL_UINT32(10, cfg.encoderStep);
  TEST_ASSERT_EQUAL_UINT32(9000, cfg.pollIdleMs);
}

/** Меню швидких дій: гортання, зміна значення та оновлення із сервера */
void test_quick_action_menu() {
  QuickAction actions[2] = {};
  actions[0].id = 3;
  actions[0].minValue = 1;
  actions[0].maxValue = 480;
  actions[0].step = 1;
  actions[0].defaultValue = 30;
  actions[1].id = 6;
  actions[1].minValue = 0.1f;
  actions[1].maxValue = 50;
  actions[1].step = 0.1f;
  actions[1].defaultValue = 2.5f;

  QuickActionMenu menu;
  TEST_ASSERT_NULL(menu.selected());
  menu.setEditing(true);
  TEST_ASSERT_FALSE(menu.isEditing());

  menu.update(actions, 2);
  TEST_ASSERT_FLOAT_WITHIN(0.01f, 30.0f, menu.value());
  menu.changeValue(5);
  TEST_ASSERT_FLOAT_WITHIN(0.01f, 35.0f, menu.value());

  // Оновлення списку не скидає значення, яке змінює користувач
  menu.update(actions, 2);
  TEST_ASSERT_FLOAT_WITHIN(0.01f, 35.0f, menu.value());
  menu.changeValue(1000);
  TEST_ASSERT_FLOAT_WITHIN(0.01f, 480.0f, menu.value());

  menu.selectNext(-1);
  TEST_ASSERT_EQUAL_INT32(6, menu.selected()->id);
  menu.changeValue(-3);
  TEST_ASSERT_FLOAT_WITHIN(0.001f, 2.2f, menu.value());
}

/** Розміщення українського тексту на екрані завширшки 21 символ */
void test_text_layout() {
  char first[64];
  char second[64];
  TEST_ASSERT_EQUAL_UINT32(3, countCharacters("їжа"));
  wrapText("Запустити таймер робіт", 21, first, second, sizeof(first));
  TEST_ASSERT_EQUAL_STRING("Запустити таймер", first);
  TEST_ASSERT_EQUAL_STRING("робіт", second);
  wrapText("Очікування", 21, first, second, sizeof(first));
  TEST_ASSERT_EQUAL_STRING("Очікування", first);
  TEST_ASSERT_EQUAL_STRING("", second);

  char small[6];
  copyText(small, "їжак");
  TEST_ASSERT_EQUAL_STRING("їж", small);

  char value[24];
  formatValue(12, 1, "pcs", Language::UK, value, sizeof(value));
  TEST_ASSERT_EQUAL_STRING("12 шт", value);
  formatValue(2.5f, 0.1f, "kg", Language::EN, value, sizeof(value));
  TEST_ASSERT_EQUAL_STRING("2.5 kg", value);
}

}  // namespace

int main() {
  UNITY_BEGIN();
  RUN_TEST(test_touch_calibration_and_tap);
  RUN_TEST(test_touch_hold_and_hysteresis);
  RUN_TEST(test_encoder_acceleration);
  RUN_TEST(test_button_short_double_long);
  RUN_TEST(test_adaptive_transport_rfc6298);
  RUN_TEST(test_telemetry_math_battery_and_rssi);
  RUN_TEST(test_ring_buffer_and_crc32);
  RUN_TEST(test_event_timestamps_rebase);
  RUN_TEST(test_utc_time);
  RUN_TEST(test_assistant_fsm_lifecycle);
  RUN_TEST(test_config_parameters);
  RUN_TEST(test_quick_action_menu);
  RUN_TEST(test_text_layout);
  return UNITY_END();
}
