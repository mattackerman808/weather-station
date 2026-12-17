package main

import (
	"math"
	"time"
)

// The few fakes that land on the beat (see hop.go) still have to make sense. A
// reading that jumps further than weather does waits for the next one of its
// kind to agree. Nothing real is lost: the station repeats each measurement
// within a minute, and its ten-minute gust for ten.

type limit struct{ jump, perMinute float64 }

var limits = map[string]limit{
	"wind":         {20, 10}, // mph, up only; a true spike comes back in the station's own gust
	"gust":         {20, 10},
	"temperature":  {3, 1},  // degrees F
	"humidity":     {10, 3}, // percent
	"rain_rate":    {1, 1},  // inches an hour
	"rain_counter": {3, 10}, // tips, up only
}

type reading struct {
	at time.Time
	v  float64
}

type checker struct{ good, held map[string]reading }

func newChecker() *checker { return &checker{map[string]reading{}, map[string]reading{}} }

func near(name string, from reading, now time.Time, v float64) bool {
	l := limits[name]
	room := l.jump + l.perMinute*now.Sub(from.at).Minutes()
	if name == "rain_counter" { // wraps at 128 and never runs backwards
		return math.Mod(v-from.v+128, 128) <= room
	}
	if name == "wind" || name == "gust" { // gusty air drops to nothing between one packet and the next
		return v-from.v <= room
	}
	return math.Abs(v-from.v) <= room
}

func (c *checker) judge(now time.Time, name string, v float64) bool {
	if _, known := limits[name]; !known {
		return true
	}
	good, seen := c.good[name]
	held, waiting := c.held[name]
	if gust := c.good["gust"]; name == "wind" && gust.v > good.v {
		good = gust // it has blown that hard in the last ten minutes
	}
	if !seen || near(name, good, now, v) || (waiting && near(name, held, now, v)) {
		return true
	}
	return false
}

// ok says whether to believe a packet. Both its readings stand or fall
// together: if one is nonsense, so is the packet.
func (c *checker) ok(now time.Time, r Reading) bool {
	all := []struct {
		name string
		v    float64
	}{{"wind", float64(r.WindMph)}, {r.Name, r.Value}}
	ok := true
	for _, x := range all {
		ok = c.judge(now, x.name, x.v) && ok
	}
	for _, x := range all {
		if ok {
			c.good[x.name] = reading{now, x.v}
			delete(c.held, x.name)
		} else {
			c.held[x.name] = reading{now, x.v}
		}
	}
	return ok
}
