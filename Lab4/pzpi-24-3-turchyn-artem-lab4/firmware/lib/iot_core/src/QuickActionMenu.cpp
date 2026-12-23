#include "QuickActionMenu.h"

#include <cmath>

namespace iot {

void QuickActionMenu::update(const QuickAction* actions, size_t count) {
  const QuickAction* current = selected();
  const int32_t currentId = current ? current->id : 0;

  count_ = (count < kMaxActions) ? count : kMaxActions;
  bool isFound = false;
  for (size_t i = 0; i < count_; ++i) {
    actions_[i] = actions[i];
    if (actions_[i].id == currentId) {
      selected_ = i;
      isFound = true;
    }
  }
  if (!isFound) {
    selected_ = 0;
    isEditing_ = false;
    resetValue();
  }
}

void QuickActionMenu::selectNext(int direction) {
  if (count_ == 0) {
    return;
  }
  const size_t shift = (direction > 0) ? 1 : count_ - 1;
  selected_ = (selected_ + shift) % count_;
  resetValue();
}

void QuickActionMenu::changeValue(int32_t steps) {
  const QuickAction* action = selected();
  if (!action) {
    return;
  }
  const float changed = value_ + static_cast<float>(steps) * action->step;
  // Округлення до кроку не дає накопичуватися похибці дробових чисел
  const float rounded = std::round(changed / action->step) * action->step;
  value_ = std::fmin(action->maxValue, std::fmax(action->minValue, rounded));
}

void QuickActionMenu::resetValue() {
  const QuickAction* action = selected();
  value_ = action ? action->defaultValue : 0.0f;
}

}  // namespace iot
