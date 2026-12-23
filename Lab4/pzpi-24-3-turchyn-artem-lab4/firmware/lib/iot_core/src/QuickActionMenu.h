#pragma once

#include <cstddef>
#include <cstdint>

#include "Types.h"

namespace iot {

/**
 * Меню швидких дій: обертання енкодера гортає дії, а після натискання на його
 * вісь змінює значення параметра вибраної дії (FE-12)
 */
class QuickActionMenu {
 public:
  static constexpr size_t kMaxActions = 6;

  /**
   * Оновлює список дій із сервера; вибрана дія та змінене користувачем
   * значення зберігаються, якщо дія досі доступна
   */
  void update(const QuickAction* actions, size_t count);

  /** Гортає дії на один крок у напрямку direction (+1 або -1) */
  void selectNext(int direction);

  /** Змінює значення параметра на steps кроків у межах [min; max] */
  void changeValue(int32_t steps);

  /** Вмикає або вимикає режим зміни значення */
  void setEditing(bool editing) { isEditing_ = editing && count_ > 0; }

  /** Повертає типове значення параметра вибраної дії */
  void resetValue();

  bool isEditing() const { return isEditing_; }
  size_t count() const { return count_; }
  size_t selectedIndex() const { return selected_; }
  float value() const { return value_; }

  /** Вибрана дія або nullptr, якщо список порожній */
  const QuickAction* selected() const {
    return count_ > 0 ? &actions_[selected_] : nullptr;
  }

 private:
  QuickAction actions_[kMaxActions] = {};
  size_t count_ = 0;
  size_t selected_ = 0;
  float value_ = 0.0f;
  bool isEditing_ = false;
};

}  // namespace iot
