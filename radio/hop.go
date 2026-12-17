package main

import "time"

// Noise passes the 16-bit CRC with our station's id a few times a day. Such a
// packet is wrong twice over: its readings are invented, and hopping for it puts
// the receiver out of step, deaf until it gives up minutes later. But the
// station is a clock: its packets come within 2 ms of a fixed beat, and noise
// doesn't. So once in step, only a packet on the beat counts.

const (
	slack = 50 * time.Millisecond // either side of the beat; mostly for this machine's hiccups
	drift = time.Millisecond      // more for each beat missed, as the two clocks part
	tries = 3                     // beats to wait for a second packet to back up a first
)

type hopper struct {
	period   time.Duration
	channels int

	following bool      // hopping along, not parked on one channel
	locked    bool      // a second packet came on the beat, so the first was real
	seq       int       // where in the hop sequence to listen
	missed    int       // beats in a row
	last      time.Time // the last beat, heard or not
}

func (h *hopper) slack() time.Duration { return slack + time.Duration(h.missed)*drift }

// heard says whether a packet that arrived now is the station's, and whether
// its readings can be used. If it's the station's, seq has moved on.
func (h *hopper) heard(now time.Time) (ours, use bool) {
	if !h.following {
		h.following, h.locked = true, false
	} else if off := now.Sub(h.last.Add(h.period)); off < -h.slack() || off > h.slack() {
		return false, false
	} else {
		h.locked = true
	}
	h.last, h.missed = now, 0
	h.seq = (h.seq + 1) % h.channels
	return true, h.locked
}

// late moves on when a beat has passed in silence. After a whole sequence of
// them the station is lost: it parks on one channel until it comes by.
func (h *hopper) late(now time.Time) (missed, lost bool) {
	if !h.following || !now.After(h.last.Add(h.period+h.slack())) {
		return false, false
	}
	h.missed++
	h.last = h.last.Add(h.period) // keep time as if it had arrived
	limit := h.channels
	if !h.locked {
		limit = tries
	}
	if h.missed > limit {
		lost = h.locked
		h.following, h.locked, h.missed, h.seq = false, false, 0, 0
		return true, lost
	}
	h.seq = (h.seq + 1) % h.channels
	return true, false
}
