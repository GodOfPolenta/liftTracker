// SPDX-License-Identifier: AGPL-3.0-or-later
#include <unity.h>

#include "ftms.h"

void setUp() {}
void tearDown() {}

static void reads_the_recorded_fields() {
  // Speed 5.70 km/h, distance 2930 m, incline 4.0 %, energy 210 kcal, heart 139, time 1891 s.
  const uint8_t m[] = {0x8C, 0x05, 0x3A, 0x02, 0x72, 0x0B, 0x00, 0x28, 0x00, 0x17, 0x00,
                       0xD2, 0x00, 0x90, 0x01, 0x07, 0x8B, 0x63, 0x07};
  const auto d = ftms::parse(m, sizeof m);
  TEST_ASSERT_TRUE(d.has_value());
  TEST_ASSERT_FLOAT_WITHIN(0.001, 5.70, *d->speed_kmh);
  TEST_ASSERT_EQUAL_UINT32(2930, *d->distance_m);
  TEST_ASSERT_FLOAT_WITHIN(0.001, 4.0, *d->incline_percent);
  TEST_ASSERT_EQUAL_UINT16(210, *d->energy_kcal);
  TEST_ASSERT_EQUAL_UINT8(139, *d->heart_bpm);
  TEST_ASSERT_EQUAL_UINT16(1891, *d->elapsed_s);
}

static void negative_incline() {
  const uint8_t m[] = {0x09, 0x00, 0xF6, 0xFF, 0x00, 0x00};
  const auto d = ftms::parse(m, sizeof m);
  TEST_ASSERT_TRUE(d.has_value());
  TEST_ASSERT_FALSE(d->speed_kmh.has_value());
  TEST_ASSERT_FLOAT_WITHIN(0.001, -1.0, *d->incline_percent);
}

static void a_short_message_is_refused() {
  const uint8_t m[] = {0x04, 0x00, 0x3A, 0x02, 0x72};
  TEST_ASSERT_FALSE(ftms::parse(m, sizeof m).has_value());
  TEST_ASSERT_FALSE(ftms::parse(m, 1).has_value());
}

int main() {
  UNITY_BEGIN();
  RUN_TEST(reads_the_recorded_fields);
  RUN_TEST(negative_incline);
  RUN_TEST(a_short_message_is_refused);
  return UNITY_END();
}
