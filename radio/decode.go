package main

// Decoding for the Davis Vantage Vue's packets. The format is unpublished; this
// follows the community's work (DeKay, kobuki, Luc Heijst's weewx-rtldavis).
// Each packet is 8 bytes, CRC checked before it gets here:
//
//	0    high nibble: which second measurement this packet carries
//	     bit 3: station battery low, bits 0-2: transmitter id - 1
//	1    wind speed now, mph
//	2    wind direction now, 0-255 around the compass
//	3-4  the second measurement
//	5    gust index and spare bits
//	6-7  CRC

const bucketInches = 0.01

type Reading struct {
	ID         int
	BatteryLow bool
	WindMph    int
	WindDir    float64 // degrees the wind comes from, true if the station was aligned
	Name       string  // topic of the second measurement, "" if none
	Value      float64
}

func Decode(b []byte) Reading {
	r := Reading{
		ID:         int(b[0] & 7),
		BatteryLow: b[0]&8 != 0,
		WindMph:    int(b[1]),
		WindDir:    float64(b[2]) * 360 / 256,
	}
	switch b[0] >> 4 {
	case 0x5: // seconds between bucket tips
		raw := (int(b[4]&0x30) << 4) | int(b[3])
		r.Name = "rain_rate"
		if raw == 0x3FF || raw == 0 {
			break
		}
		secs := float64(raw)
		if b[4]&0x40 == 0 { // heavy rain counts in sixteenths
			secs /= 16
		}
		r.Value = 3600 / secs * bucketInches
	case 0x8: // signed tenths of a degree F; 0xFFC is "no sensor"
		raw := int(int16(uint16(b[3])<<8|uint16(b[4]))) >> 4
		if b[3] == 0xFF && b[4]&0xF0 == 0xC0 {
			break
		}
		r.Name, r.Value = "temperature", float64(raw)/10
	case 0x9: // highest gust of the last ten minutes
		r.Name, r.Value = "gust", float64(b[3])
	case 0xA:
		raw := int(b[4]>>4)<<8 | int(b[3])
		if raw == 0 || raw > 1000 {
			break
		}
		r.Name, r.Value = "humidity", float64(raw)/10
	case 0xE: // running tip counter, 0-127; bit 7 set means no bucket fitted
		if b[3]&0x80 == 0 {
			r.Name, r.Value = "rain_counter", float64(b[3])
		}
	}
	return r
}
