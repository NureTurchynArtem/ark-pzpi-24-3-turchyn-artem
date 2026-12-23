/**
 * Модель ємнісного датчика дотику для симулятора Wokwi.
 *
 * Симулятор не емулює сенсорні виводи ESP32, тому датчик описано окремою
 * мікросхемою. Вхід TOUCH з'єднано з кнопкою, яка імітує палець, а на вихід OUT
 * подається аналоговий сигнал, подібний до сигналу справжнього датчика: базовий
 * рівень із повільним дрейфом, випадковий шум і плавне зростання під час дотику.
 */
#include <math.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdlib.h>

/* Оголошення функцій середовища Wokwi Chips API, які використовує модель */
typedef int32_t pin_t;
typedef uint32_t timer_t;

typedef struct {
  void *user_data;
  void (*callback)(void *user_data);
  uint32_t reserved[8];
} timer_config_t;

enum { LOW = 0, INPUT_PULLUP = 2, ANALOG = 4 };

#define WOKWI_IMPORT(name) extern __attribute__((import_name(name)))

WOKWI_IMPORT("pinInit") pin_t pin_init(const char *name, uint32_t mode);
WOKWI_IMPORT("pinRead") uint32_t pin_read(pin_t pin);
WOKWI_IMPORT("pinDACWrite") float pin_dac_write(pin_t pin, float voltage);
WOKWI_IMPORT("timerInit") timer_t timer_init(const timer_config_t *config);
WOKWI_IMPORT("timerStart")
void timer_start(timer_t timer, uint32_t micros, bool repeat);

__attribute__((export_name("__wokwi_api_version_1"))) int api_version(void) {
  return 1;
}

static const uint32_t SAMPLE_PERIOD_US = 5000;
static const float BASE_VOLTAGE = 0.50f;
static const float TOUCH_VOLTAGE = 1.35f;
static const float NOISE_VOLTAGE = 0.02f;
static const float DRIFT_VOLTAGE = 0.03f;
static const float DRIFT_PERIOD_SEC = 90.0f;
static const float RISE_FACTOR = 0.18f;
static const float TWO_PI = 6.2831853f;

typedef struct {
  pin_t touch_pin;
  pin_t out_pin;
  float touch_level;
  float elapsed_sec;
} chip_state_t;

/** Випадкове число з наближено нормальним розподілом (сума рівномірних) */
static float normal_noise(void) {
  float sum = 0.0f;
  for (int i = 0; i < 12; i++) {
    sum += (float)rand() / (float)RAND_MAX;
  }
  return sum - 6.0f;
}

/** Обчислює наступний відлік сигналу та подає його на вихід */
static void on_sample(void *user_data) {
  chip_state_t *chip = user_data;
  const float target = pin_read(chip->touch_pin) == LOW ? 1.0f : 0.0f;
  chip->touch_level += RISE_FACTOR * (target - chip->touch_level);
  chip->elapsed_sec += (float)SAMPLE_PERIOD_US / 1e6f;

  const float drift =
      DRIFT_VOLTAGE * sinf(TWO_PI * chip->elapsed_sec / DRIFT_PERIOD_SEC);
  pin_dac_write(chip->out_pin, BASE_VOLTAGE + drift +
                                   TOUCH_VOLTAGE * chip->touch_level +
                                   NOISE_VOLTAGE * normal_noise());
}

__attribute__((export_name("chipInit"))) void chip_init(void) {
  chip_state_t *chip = calloc(1, sizeof(chip_state_t));
  chip->touch_pin = pin_init("TOUCH", INPUT_PULLUP);
  chip->out_pin = pin_init("OUT", ANALOG);

  const timer_config_t config = {.user_data = chip, .callback = on_sample};
  timer_start(timer_init(&config), SAMPLE_PERIOD_US, true);
}
