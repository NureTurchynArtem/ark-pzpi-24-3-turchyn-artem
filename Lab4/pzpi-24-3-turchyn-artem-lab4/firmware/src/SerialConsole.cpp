#include "SerialConsole.h"

#include <cstdarg>
#include <cstdio>

namespace iot {

namespace {

constexpr size_t kMaxInputLength = 160;
constexpr size_t kMaxLogLength = 320;
constexpr char kBackspace = 0x08;
constexpr char kDelete = 0x7F;

struct CommandName {
  const char* name;
  ConsoleAction action;
};

constexpr CommandName kCommands[] = {
    {"help", ConsoleAction::HELP},
    {"status", ConsoleAction::STATUS},
    {"config", ConsoleAction::SHOW_CONFIG},
    {"set", ConsoleAction::SET},
    {"wifi", ConsoleAction::WIFI},
    {"offline", ConsoleAction::OFFLINE},
    {"calibrate", ConsoleAction::CALIBRATE},
    {"telemetry", ConsoleAction::TELEMETRY},
    {"sim-touch", ConsoleAction::SIMULATE_TOUCH},
    {"reboot", ConsoleAction::REBOOT},
    {"factory-reset", ConsoleAction::FACTORY_RESET},
};

/** Відокремлює від рядка перше слово */
String takeWord(String& line) {
  const int space = line.indexOf(' ');
  const String word = (space < 0) ? line : line.substring(0, space);
  line = (space < 0) ? String() : line.substring(space + 1);
  line.trim();
  return word;
}

}  // namespace

void SerialConsole::begin(uint32_t baudRate) {
  Serial.setTxBufferSize(2048);
  Serial.begin(baudRate);
}

bool SerialConsole::poll(ConsoleCommand& command) {
  while (Serial.available() > 0) {
    const char symbol = static_cast<char>(Serial.read());
    if (symbol == '\r' || symbol == '\n') {
      input_.trim();
      if (input_.length() == 0) {
        continue;
      }
      Serial.print("\r\n");
      command = parse(input_);
      input_ = "";
      return true;
    }
    if (symbol == kBackspace || symbol == kDelete) {
      if (input_.length() > 0) {
        input_.remove(input_.length() - 1);
        Serial.print("\b \b");
      }
    } else if (symbol >= ' ' && input_.length() < kMaxInputLength) {
      input_ += symbol;
      Serial.print(symbol);
    }
  }
  return false;
}

ConsoleCommand SerialConsole::parse(const String& line) {
  String rest = line;
  const String name = takeWord(rest);
  ConsoleCommand command{ConsoleAction::UNKNOWN, "", ""};
  for (const CommandName& item : kCommands) {
    if (name == item.name) {
      command.action = item.action;
    }
  }
  command.first = takeWord(rest);
  command.second = rest;
  return command;
}

void SerialConsole::log(const char* format, ...) {
  char line[kMaxLogLength];
  va_list args;
  va_start(args, format);
  std::vsnprintf(line, sizeof(line), format, args);
  va_end(args);

  // Незавершена команда стирається, а після запису журналу друкується знову
  String output = input_.length() > 0 ? "\r\033[K" : "";
  output += line;
  output += "\r\n";
  output += input_;
  Serial.print(output);
}

void SerialConsole::printHelp() {
  log("Команди консолі:");
  log("  status                 стан пристрою, датчика та зв'язку");
  log("  config                 усі налаштування та їхні межі");
  log("  set <назва> <значення> змінити налаштування");
  log("  wifi <мережа> [пароль] підключитися до іншої мережі");
  log("  offline on|off         імітувати відсутність зв'язку");
  log("  calibrate              заново калібрувати датчик дотику");
  log("  telemetry              надіслати показники зараз");
  log("  sim-touch <мс>         імітувати дотик заданої тривалості");
  log("  reboot                 перезавантажити пристрій");
  log("  factory-reset          повернути заводські налаштування");
}

}  // namespace iot
