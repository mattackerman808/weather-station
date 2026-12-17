# CLAUDE.md

Weather for one house. See README.md for the parts, commands and MQTT topics. Sibling of `~/git/energy` (same stack and conventions).

## Things that aren't obvious

- **Open dongles by serial only.** rtl2 has two (`WX915` here, `FM985` for 808 Radio) and upstream rtldavis ignores its `-d` flag. `wxradio` requires `-d`.
- **Noise passes the packets' CRC with our id a few times a day.** `radio/hop.go` takes only packets on the station's 2.5625 s beat, and `radio/plausible.go` holds a sudden jump until a second packet agrees. `wxradio` logs each one it ignores.
- **The broker replays the last message on every topic when a subscriber connects.** `Station.handle` judges everything by its own `ts`; never use arrival time.
- **Rain is a 0-127 counter that wraps**, and goes back to 0 if the station loses power. `rainBetween` tells the two apart by whether that much rain was possible. The last reading is in `kv`, so rain that fell while the server was down is booked on its return (up to 1.27 in).
- The station reports whole mph. The console shows decimals it must get elsewhere, so small differences from it are expected.
- The roof unit sends no pressure or indoor readings. Those come from WeatherLink's v2 API (`davis.ts`) and are simply absent without a key. Errors must never log the URL: it carries the key.
- **The internet port (`WEATHER_PUBLIC_PORT`) has no login.** It serves `outside(live)`: no indoor readings, no site name, sun times to the minute. A new field on `Live` or in history is public unless `outside.ts` says otherwise.
- The clock in the header is the house's GPS clock (`WEATHER_NTP_HOST`), never the server's or the viewer's. `server/src/ntp.ts` reads it, `web/src/lib/clock.svelte.ts` reads the server, and "within" is a true bound (root distance plus half of each trip). With no answer it disappears rather than guess.
- Rows from before 2026-12-15 06:19 UTC came from Davis's archive (`import.ts`, once; `davis.imported` in `kv`): one per 15 minutes plus one each for the high, low and gust, not one a minute. So average over time buckets, never count rows.
- `minute` is kept for good and is the only history table. Wind direction is averaged as a vector (`u`, `v`); never average degrees.

## Design

A weather station's recording chart: pale green ruled paper by day, neutral graphite at night (the sun at the house decides; a green night was tried and disliked), one ink per subject. Violet is wind, red is temperature, blue is water in any form. Violet and blue are too close for some color-blind readers to share axes: keep them on separate strips. Neighbouring strips pass the dataviz palette validator on both grounds.

Encode Sans throughout; figures are the same family set narrow (`font-stretch`). No cards, no all-caps labels, no icons for weather. The live wind barb is the one loud thing; it replaced a polar trace that read as a radar scope, so no rings or spokes. Barbs follow chart convention (`web/src/lib/barb.ts`): knots, feathers clockwise of the staff, calm as a double circle. Figures stay in mph. A calm evening is the common case here, so look at every change with `WEATHER_MOCK=1` (calm) as well as `WEATHER_MOCK=windy`, at 1440 and 390 px, light and dark.
