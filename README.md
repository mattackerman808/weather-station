# Weather

Live weather from the Davis Vantage Vue on the roof, and its history. No cloud in the path: an RTL-SDR dongle hears the station itself.

    roof unit --915 MHz--> wxradio (radio/) --MQTT--> server/ --WebSocket--> web/
                                                         \--MQTT--> weather/summary, for panel and others

- `radio/`: `wxradio`, in Go. Follows the station across its 51 channels, decodes each packet, publishes it. Needs librtlsdr.
- `server/`: Node (22.13 or later). Books one row a minute into SQLite, works out what a packet can't say (today's rain, highs, dew point), serves the page.
- `web/`: the page, in Svelte.

## Run it

    npm install
    npm run build
    WEATHER_MOCK=1 npm start          # invented weather, http://127.0.0.1:4200
    WEATHER_MOCK=storm npm start      # wind and rain now; or windy

For the real thing, copy `.env.example` to `.env`, start a broker (`npm run broker` is one for this machine only; `brew install mosquitto`), then run `wxradio -d <dongle serial>` pointed at it. `npm run dev` gives live reload on :5175.

    npm test            # server: rain counter, gusts, history
    npm run typecheck
    cd radio && go test .

On a Mac, build the radio with `CGO_CFLAGS=-I/opt/homebrew/include CGO_LDFLAGS=-L/opt/homebrew/lib go build .`

## Topics

All retained, all JSON but `status`, every reading with its own `ts` in ms.

| Topic | Payload | How often |
|---|---|---|
| `weather/roof/status` | `online` or `offline` | on change; the broker sends `offline` if wxradio vanishes |
| `weather/roof/wind` | `{ts, mph, dir}` | every packet, 2.56 s |
| `weather/roof/temperature`, `humidity`, `gust`, `rain_rate`, `rain_counter` | `{ts, value}` | each 10 s to a minute |
| `weather/roof/radio` | `{ts, received, missed, resyncs, ignored, batteryLow}` | 10 s |
| `weather/summary` | the app's whole current state (`Live` in `server/src/types.ts`) | 10 s |

`rain_counter` is the station's own 0-127 tip count, not inches: subscribers that want rain should read `weather/summary`.

The demodulator in `radio/internal` is [rtldavis](https://github.com/lheijst/rtldavis), GPLv3; see `radio/LICENSE`.
