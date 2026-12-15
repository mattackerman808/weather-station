# CLAUDE.md

Weather for one house. See README.md for the parts, commands and MQTT topics. Sibling of `~/git/energy` (same stack and conventions).

## Things that aren't obvious

- **Open dongles by serial only.** rtl2 has two (`WX915` here, `FM985` for 808 Radio) and upstream rtldavis ignores its `-d` flag. `wxradio` requires `-d`.
- **The broker replays the last message on every topic when a subscriber connects.** `Station.handle` judges everything by its own `ts`; never use arrival time.
- **Rain is a 0-127 counter that wraps**, and goes back to 0 if the station loses power. `rainBetween` tells the two apart by whether that much rain was possible. The last reading is in `kv`, so rain that fell while the server was down is booked on its return (up to 1.27 in).
- The station reports whole mph. The console shows decimals it must get elsewhere, so small differences from it are expected.
- The roof unit sends no pressure or indoor readings. Those come from WeatherLink's v2 API (`davis.ts`) and are simply absent without a key. Errors must never log the URL: it carries the key.
- `minute` is kept for good and is the only history table. Wind direction is averaged as a vector (`u`, `v`); never average degrees.

## Design

A weather station's recording chart: pale green ruled paper by day, bottle green at night (the sun at the house decides), one ink per subject. Violet is wind, red is temperature, blue is water in any form. Violet and blue are too close for some color-blind readers to share axes: keep them on separate strips. Neighbouring strips pass the dataviz palette validator on both grounds.

Encode Sans throughout; figures are the same family set narrow (`font-stretch`). No cards, no all-caps labels, no icons for weather. The dial is the one loud thing. A calm evening is the common case here, so look at every change with `WEATHER_MOCK=1` (calm) as well as `WEATHER_MOCK=windy`, at 1440 and 390 px, light and dark.
