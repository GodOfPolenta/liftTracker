// SPDX-License-Identifier: AGPL-3.0-or-later
// Treadmill Data of the Bluetooth fitness machine service (FTMS 1.0, section 4.9): only the fields recorded.
// Same reading as FtmsParser in android/core.
#pragma once

#include <cstddef>
#include <cstdint>
#include <optional>

namespace ftms {

struct TreadmillData {
  std::optional<float> speed_kmh;
  std::optional<uint32_t> distance_m;
  std::optional<float> incline_percent;
  std::optional<uint16_t> energy_kcal;
  std::optional<uint8_t> heart_bpm;
  std::optional<uint16_t> elapsed_s;
};

// Nothing when the message is shorter than its flags say.
inline std::optional<TreadmillData> parse(const uint8_t *data, size_t size) {
  size_t at = 0;
  bool whole = true;
  auto read = [&](size_t bytes) -> uint32_t {
    if (at + bytes > size) {
      whole = false;
      return 0;
    }
    uint32_t value = 0;
    for (size_t i = 0; i < bytes; i++) value |= static_cast<uint32_t>(data[at + i]) << (8 * i);
    at += bytes;
    return value;
  };
  const uint32_t flags = read(2);
  auto has = [&](int bit) { return (flags >> bit & 1) != 0; };

  TreadmillData d;
  if (!has(0)) d.speed_kmh = read(2) * 0.01f;  // "More data" is inverted: the speed is there when it is 0
  if (has(1)) read(2);                         // average speed
  if (has(2)) d.distance_m = read(3);
  if (has(3)) {
    d.incline_percent = static_cast<int16_t>(read(2)) * 0.1f;
    read(2);  // ramp angle
  }
  if (has(4)) read(4);  // elevation gain
  if (has(5)) read(1);  // pace
  if (has(6)) read(1);  // average pace
  if (has(7)) {
    const uint16_t total = read(2);
    if (total != 0xFFFF) d.energy_kcal = total;  // 0xFFFF: not available
    read(3);                                     // per hour, per minute
  }
  if (has(8)) {
    const uint8_t bpm = read(1);
    if (bpm != 0) d.heart_bpm = bpm;
  }
  if (has(9)) read(1);  // metabolic equivalent
  if (has(10)) d.elapsed_s = read(2);
  if (!whole) return std::nullopt;
  return d;
}

}  // namespace ftms
