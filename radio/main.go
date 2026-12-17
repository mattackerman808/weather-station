// wxradio listens to a Davis Vantage Vue on 915 MHz with an RTL-SDR dongle and
// publishes each reading to MQTT. It keeps no history and does no arithmetic
// beyond decoding: whoever subscribes does that.
//
// The demodulator (internal/) is rtldavis by Douglas Hall and Luc Heijst, GPLv3,
// unchanged but for import paths. The hop loop here is a rewrite of rtldavis's
// main.go for one transmitter that also opens the dongle it was asked for:
// upstream takes -d and then opens device 0 anyway.
package main

import (
	"encoding/json"
	"flag"
	"io"
	"log"
	"math"
	"os"
	"os/signal"
	"sync/atomic"
	"syscall"
	"time"

	mqtt "github.com/eclipse/paho.mqtt.golang"
	rtlsdr "github.com/jpoirier/gortlsdr"

	"weather/radio/internal/protocol"
)

type publisher struct {
	c    mqtt.Client
	root string
}

func (p publisher) send(topic string, v any) {
	b, _ := json.Marshal(v)
	p.c.Publish(p.root+"/"+topic, 0, true, b)
}

type value struct {
	TS    int64   `json:"ts"`
	Value float64 `json:"value"`
}
type wind struct {
	TS  int64   `json:"ts"`
	Mph int     `json:"mph"`
	Dir float64 `json:"dir"`
}
type radio struct {
	TS         int64 `json:"ts"`
	Received   int   `json:"received"`
	Missed     int   `json:"missed"`
	Resyncs    int   `json:"resyncs"`
	Ignored    int   `json:"ignored"`
	BatteryLow bool  `json:"batteryLow"`
}

func env(k, def string) string {
	if v := os.Getenv(k); v != "" {
		return v
	}
	return def
}

func main() {
	serial := flag.String("d", env("WX_DONGLE", ""), "serial number of the dongle to use (required; see rtl_test)")
	station := flag.Int("id", 1, "transmitter id set on the station, 1-8")
	region := flag.String("tf", env("WX_REGION", "US"), "frequencies: US, EU or NZ")
	gain := flag.Int("gain", 0, "tuner gain in tenths of a dB, 0 for automatic")
	broker := flag.String("broker", env("MQTT_URL", "tcp://127.0.0.1:1883"), "MQTT broker")
	root := flag.String("topic", env("WX_TOPIC", "weather/roof"), "MQTT topic prefix")
	verbose := flag.Bool("v", false, "log every packet")
	flag.Parse()
	if *serial == "" {
		log.Fatal("-d is required: this machine may have other dongles with their own jobs")
	}
	if *station < 1 || *station > 8 {
		log.Fatal("-id must be 1-8")
	}

	// Retained "online", and the broker says "offline" for us if we vanish.
	opts := mqtt.NewClientOptions().AddBroker(*broker).SetClientID("wxradio-"+*serial).
		SetUsername(os.Getenv("MQTT_USER")).SetPassword(os.Getenv("MQTT_PASS")).
		SetKeepAlive(15*time.Second).SetConnectRetry(true).SetConnectRetryInterval(5*time.Second).
		SetMaxReconnectInterval(15*time.Second).SetWill(*root+"/status", "offline", 1, true)
	opts.OnConnect = func(c mqtt.Client) {
		log.Printf("connected to %s", *broker)
		c.Publish(*root+"/status", 1, true, "online")
	}
	opts.OnConnectionLost = func(_ mqtt.Client, err error) { log.Printf("broker connection lost: %v", err) }
	pub := publisher{mqtt.NewClient(opts), *root}
	pub.c.Connect() // keeps trying in the background

	idx, err := rtlsdr.GetIndexBySerial(*serial)
	if err != nil || idx < 0 {
		log.Fatalf("no dongle with serial %q: %v", *serial, err)
	}
	dev, err := rtlsdr.Open(idx)
	if err != nil {
		log.Fatalf("opening dongle %s: %v", *serial, err)
	}

	id := *station - 1
	period := 2562500*time.Microsecond + time.Duration(id)*62500*time.Microsecond
	p := protocol.NewParser(14, *region)
	hop := p.SetHop(0, id)
	must := func(what string, err error) {
		if err != nil {
			log.Fatalf("%s: %v", what, err)
		}
	}
	must("tuning", dev.SetCenterFreq(hop.ChannelFreq))
	must("sample rate", dev.SetSampleRate(p.Cfg.SampleRate))
	must("gain mode", dev.SetTunerGainMode(*gain != 0))
	if *gain != 0 {
		must("gain", dev.SetTunerGain(*gain))
	}
	must("buffer", dev.ResetBuffer())

	in, out := io.Pipe()
	var lastData atomic.Int64
	lastData.Store(time.Now().UnixNano())
	go func() {
		err := dev.ReadAsync(func(buf []byte) {
			lastData.Store(time.Now().UnixNano())
			out.Write(buf)
		}, nil, 1, p.Cfg.BlockSize2)
		log.Fatalf("dongle stopped sending: %v", err)
	}()
	// A dongle that wedges or is unplugged can leave ReadAsync blocked with
	// nothing arriving. Exit, and let the service manager start us afresh.
	go func() {
		for range time.Tick(5 * time.Second) {
			if time.Since(time.Unix(0, lastData.Load())) > 10*time.Second {
				log.Fatal("no samples from the dongle for 10 s")
			}
		}
	}()
	// Retuning from the reading goroutine would stall the callback it waits on.
	tune := make(chan protocol.Hop, 4)
	go func() {
		for h := range tune {
			if err := dev.SetCenterFreq(h.ChannelFreq + h.FreqCorr); err != nil {
				log.Printf("tuning to %d: %v", h.ChannelFreq, err)
			}
		}
	}()

	sig := make(chan os.Signal, 1)
	signal.Notify(sig, syscall.SIGINT, syscall.SIGTERM, syscall.SIGHUP)
	go func() {
		<-sig
		pub.c.Publish(*root+"/status", 1, true, "offline").WaitTimeout(time.Second)
		pub.c.Disconnect(250)
		os.Exit(0)
	}()

	// Park on one channel until the station comes past, then hop with it.
	var (
		h     = hopper{period: period, channels: p.ChannelCount}
		check = newChecker()
		stats radio
		low   bool
	)
	log.Printf("listening on dongle %s for station %d, up to %.0f s to find it", *serial, *station, (time.Duration(p.ChannelCount) * period).Seconds())
	block := make([]byte, p.Cfg.BlockSize2)
	for {
		if _, err := io.ReadFull(in, block); err != nil {
			log.Fatal(err)
		}
		now := time.Now()
		for _, msg := range p.Parse(p.Demodulate(block)) {
			if int(msg.ID) != id {
				continue
			}
			since, wasLocked := now.Sub(h.last), h.locked
			ours, use := h.heard(now)
			if !ours {
				// The same packet can decode again from the overlap between blocks.
				if since > slack {
					stats.Ignored++
					log.Printf("ignored %X: came %d ms after the last, not %d", msg.Data, since.Milliseconds(), period.Milliseconds())
				}
				continue
			}
			tune <- p.SetHop(h.seq, id)
			if !use {
				continue
			}
			if !wasLocked {
				log.Print("station found")
			}
			stats.Received++
			r := Decode(msg.Data)
			ts := now.UnixMilli()
			if *verbose {
				log.Printf("%X %+v", msg.Data, r)
			}
			if check.ok(now, r) {
				pub.send("wind", wind{ts, r.WindMph, math.Round(r.WindDir)})
				if r.Name != "" {
					pub.send(r.Name, value{ts, math.Round(r.Value*1000) / 1000})
				}
				stats.BatteryLow, low = r.BatteryLow && low, r.BatteryLow
			} else {
				stats.Ignored++
				log.Printf("ignored %X until another agrees: wind %d mph, %s %g", msg.Data, r.WindMph, r.Name, r.Value)
			}
			stats.TS = ts
			if stats.Received%4 == 0 {
				pub.send("radio", stats)
			}
		}
		if missed, lost := h.late(now); missed {
			if h.locked || lost {
				stats.Missed++
			}
			if lost {
				log.Print("station lost, waiting for it on one channel")
				stats.Resyncs++
			}
			tune <- p.SetHop(h.seq, id)
		}
	}
}
