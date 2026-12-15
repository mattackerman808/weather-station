package main

import (
	"encoding/hex"
	"math"
	"testing"
)

// The first five are real packets from the station (2026-12-14).
func TestDecode(t *testing.T) {
	for _, c := range []struct {
		hex, name string
		value     float64
		mph       int
		dir       float64
		low       bool
	}{
		{"8000991E4B00689C", "temperature", 48.4, 0, 215.2, false},
		{"A000990D3B004FFE", "humidity", 78.1, 0, 215.2, false},
		{"E00099530300EC1D", "rain_counter", 83, 0, 215.2, false},
		{"500099FF7300D715", "rain_rate", 0, 0, 215.2, false},
		{"900099000300AE1F", "gust", 0, 0, 215.2, false},
		{"800C40FE7B000000", "temperature", -2.5, 12, 90, false},
		{"8800FFFFC0000000", "", 0, 0, 358.6, true},
		{"5003002440000000", "rain_rate", 1, 3, 0, false},
		{"5003002400000000", "rain_rate", 16, 3, 0, false},
		{"E000008000000000", "", 0, 0, 0, false},
	} {
		b, _ := hex.DecodeString(c.hex)
		r := Decode(b)
		if r.Name != c.name || math.Abs(r.Value-c.value) > 1e-6 || r.WindMph != c.mph || math.Abs(r.WindDir-c.dir) > 0.1 || r.BatteryLow != c.low {
			t.Errorf("%s: got %+v", c.hex, r)
		}
	}
}
