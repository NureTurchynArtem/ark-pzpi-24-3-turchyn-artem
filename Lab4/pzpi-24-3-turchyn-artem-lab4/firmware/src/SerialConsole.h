#pragma once

#include <Arduino.h>

namespace iot {

/** Команди консолі налаштування (FE-18) */
enum class ConsoleAction : uint8_t {
  HELP,
  STATUS,
  SHOW_CONFIG,
  SET,
  WIFI,
  OFFLINE,
  CALIBRATE,
  TELEMETRY,
  SIMULATE_TOUCH,
  REBOOT,
  FACTORY_RESET,
  UNKNOWN
};

/** Розібраний рядок консолі: команда та її аргументи */
struct ConsoleCommand {
  ConsoleAction action;
  String first;
  String second;
};

/**
 * Консоль послідовного порту: приймає команди, показуючи введений текст, і
 * друкує журнал роботи так, щоб він не розривав рядок, який вводять
 */
class SerialConsole {
 public:
  void begin(uint32_t baudRate);

  /** Читає символи без блокування; true, якщо введено повну команду */
  bool poll(ConsoleCommand& command);

  /** Друкує рядок журналу у форматі printf */
  void log(const char* format, ...) __attribute__((format(printf, 2, 3)));

  void printHelp();

 private:
  static ConsoleCommand parse(const String& line);

  String input_;
};

}  // namespace iot
