// SPDX-License-Identifier: AGPL-3.0-or-later
// First test of the treadmill bridge: finds a treadmill, reads it and prints what it says on the USB serial port.
// It only listens. It never writes to the control point, so it cannot start, stop or change anything.
#include <Arduino.h>
#include <NimBLEDevice.h>

#include "ftms.h"

static const NimBLEUUID kFitnessMachine(static_cast<uint16_t>(0x1826));
static const NimBLEUUID kTreadmillData(static_cast<uint16_t>(0x2ACD));
static constexpr uint32_t kScanMs = 10000;
static constexpr uint32_t kSilenceMs = 15000;

static volatile uint32_t last_message_ms = 0;

static void on_data(NimBLERemoteCharacteristic *, uint8_t *data, size_t size, bool) {
  last_message_ms = millis();
  Serial.print("raw");
  for (size_t i = 0; i < size; i++) Serial.printf(" %02X", data[i]);
  const auto d = ftms::parse(data, size);
  if (!d) {
    Serial.println("  (not understood)");
    return;
  }
  if (d->speed_kmh) Serial.printf("  %.1f km/h", *d->speed_kmh);
  if (d->incline_percent) Serial.printf("  incline %.1f %%", *d->incline_percent);
  if (d->distance_m) Serial.printf("  %lu m", static_cast<unsigned long>(*d->distance_m));
  if (d->elapsed_s) Serial.printf("  %u s", *d->elapsed_s);
  if (d->energy_kcal) Serial.printf("  %u kcal", *d->energy_kcal);
  if (d->heart_bpm) Serial.printf("  heart %u", *d->heart_bpm);
  Serial.println();
}

// The treadmill found by its service; everything seen is listed, for a machine that does not advertise it.
static const NimBLEAdvertisedDevice *find_treadmill() {
  NimBLEScan *scan = NimBLEDevice::getScan();
  scan->clearResults();
  scan->setActiveScan(true);
  Serial.println("Searching for 10 seconds...");
  const NimBLEScanResults found = scan->getResults(kScanMs, false);
  const NimBLEAdvertisedDevice *treadmill = nullptr;
  for (int i = 0; i < found.getCount(); i++) {
    const NimBLEAdvertisedDevice *device = found.getDevice(i);
    const bool match = device->isAdvertisingService(kFitnessMachine);
    if (device->haveName() || match) {
      Serial.printf("  %s \"%s\" signal %d%s\n", device->getAddress().toString().c_str(), device->getName().c_str(),
                    device->getRSSI(), match ? "  <- treadmill or other fitness machine" : "");
    }
    if (match && !treadmill) treadmill = device;
  }
  return treadmill;
}

static void read_until_lost(const NimBLEAdvertisedDevice *device) {
  NimBLEClient *client = NimBLEDevice::createClient();
  Serial.println("Connecting...");
  if (client->connect(device)) {
    NimBLERemoteService *service = client->getService(kFitnessMachine);
    NimBLERemoteCharacteristic *data = service ? service->getCharacteristic(kTreadmillData) : nullptr;
    if (data && data->canNotify() && data->subscribe(true, on_data)) {
      Serial.println("CONNECTED. Start the belt from its console: the values appear below.");
      last_message_ms = millis();
      while (client->isConnected()) {
        if (millis() - last_message_ms > kSilenceMs) {
          Serial.println("Connected, but the treadmill has been silent for 15 seconds.");
          last_message_ms = millis();
        }
        delay(200);
      }
      Serial.println("Connection ended.");
    } else {
      Serial.println("Connected, but it sends no treadmill data.");
    }
  } else {
    Serial.println("Could not connect. Is a phone connected to the treadmill?");
  }
  NimBLEDevice::deleteClient(client);
}

void setup() {
  Serial.begin(115200);
  delay(1000);
  Serial.println("\nliftTracker treadmill test: it only listens.");
  NimBLEDevice::init("liftTracker");
}

void loop() {
  if (const NimBLEAdvertisedDevice *device = find_treadmill()) {
    read_until_lost(device);
  } else {
    Serial.println("No treadmill found. Switch it on and close the apps connected to it.");
  }
  delay(3000);
}
