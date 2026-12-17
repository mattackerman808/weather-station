package main

import (
	"testing"
	"time"
)

const beat = 2562500 * time.Microsecond

// A station heard on the beat, with its own idea of which channel it's on.
func lockedHopper(t *testing.T) (*hopper, time.Time) {
	t.Helper()
	h, now := &hopper{period: beat, channels: 51}, time.Unix(1_800_000_000, 0)
	if ours, use := h.heard(now); !ours || use {
		t.Fatal("the first packet should be followed but not used")
	}
	now = now.Add(beat)
	if ours, use := h.heard(now); !ours || !use {
		t.Fatal("the second, on the beat, should be used")
	}
	return h, now
}

func TestFakeBetweenBeatsChangesNothing(t *testing.T) {
	h, now := lockedHopper(t)
	before := *h
	for _, ms := range []int{2, 400, 1300, 2500} {
		if ours, _ := h.heard(now.Add(time.Duration(ms) * time.Millisecond)); ours || *h != before {
			t.Errorf("%d ms after a packet: taken as the station's", ms)
		}
	}
	if ours, use := h.heard(now.Add(beat + 2*time.Millisecond)); !ours || !use {
		t.Error("the station's next packet was refused")
	}
}

func TestFakeOnTheBeatKeepsStep(t *testing.T) {
	h, now := lockedHopper(t)
	h.heard(now.Add(beat - 45*time.Millisecond))
	if ours, _ := h.heard(now.Add(2 * beat)); !ours {
		t.Error("lost step after a fake just inside the slack")
	}
}

func TestMissesKeepStepThenGiveUp(t *testing.T) {
	h, now := lockedHopper(t)
	seq := h.seq
	silent := func(n int) (lost bool) {
		for i := 0; i < n; i++ {
			now = now.Add(beat)
			if m, l := h.late(now.Add(200 * time.Millisecond)); !m {
				t.Fatal("silence not noticed")
			} else if l {
				return true
			}
		}
		return false
	}
	if silent(40) || h.seq != (seq+40)%51 {
		t.Fatal("should still be hopping along after 40 misses")
	}
	now = now.Add(beat)
	if ours, _ := h.heard(now.Add(20 * time.Millisecond)); !ours { // the clocks have drifted
		t.Fatal("refused the station after a silence")
	}
	if !silent(52) || h.following || h.seq != 0 {
		t.Fatal("should have given up and parked")
	}
}

func TestFakeWhileSearchingIsDroppedSoon(t *testing.T) {
	h, now := &hopper{period: beat, channels: 51}, time.Unix(1_800_000_000, 0)
	h.heard(now)
	for i := 1; i <= tries+1; i++ {
		if _, lost := h.late(now.Add(time.Duration(i)*beat + 100*time.Millisecond)); lost {
			t.Error("never had the station, so can't lose it")
		}
	}
	if h.following {
		t.Error("still following a fake")
	}
}

func TestPlausible(t *testing.T) {
	c, now := newChecker(), time.Unix(1_800_000_000, 0)
	say := func(after time.Duration, name string, v float64, mph int) bool {
		now = now.Add(after)
		return c.ok(now, Reading{Name: name, Value: v, WindMph: mph})
	}
	for _, x := range []struct {
		what  string
		after time.Duration
		name  string
		v     float64
		mph   int
		want  bool
	}{
		{"first", 0, "temperature", 52.9, 0, true},
		{"the fake of December 16", 10 * time.Second, "temperature", 173.1, 22, false},
		{"the truth after it", 10 * time.Second, "temperature", 52.9, 0, true},
		{"8 degrees", 10 * time.Second, "temperature", 8, 1, false},
		{"another fake doesn't back it up", 10 * time.Second, "temperature", 120, 1, false},
		{"still the truth", 10 * time.Second, "temperature", 52.8, 1, true},
		{"a sunrise", time.Minute, "temperature", 54.5, 1, true},
		{"a real jump", 10 * time.Second, "temperature", 70, 1, false},
		{"agreed", 10 * time.Second, "temperature", 69.8, 1, true},
		{"after an hour away", time.Hour, "temperature", 95, 1, true},
		{"rain", time.Second, "rain_counter", 126, 1, true},
		{"tips past the wrap", 20 * time.Second, "rain_counter", 1, 1, true},
		{"a fake count", 20 * time.Second, "rain_counter", 90, 1, false},
		{"the count goes on", 20 * time.Second, "rain_counter", 2, 1, true},
		{"it never runs backwards", 20 * time.Second, "rain_counter", 1, 1, false},
		{"unless the station restarted", 20 * time.Second, "rain_counter", 1, 1, true},
		{"a front arrives", 3 * time.Second, "gust", 18, 18, true},
		{"and blows", 3 * time.Second, "", 0, 35, true},
		{"a squall needs a second look", 3 * time.Second, "", 0, 60, false},
		{"and gets it", 3 * time.Second, "", 0, 56, true},
		{"a lull", 3 * time.Second, "", 0, 4, true},
		{"the next gust, alone", 3 * time.Second, "", 0, 45, false},
		{"another lull", 3 * time.Second, "", 0, 5, true},
		{"the station's own gust", 3 * time.Second, "gust", 45, 6, false},
		{"says it again", 20 * time.Second, "gust", 45, 6, true},
		{"so now gusts like it pass", 3 * time.Second, "", 0, 47, true},
		{"and lulls", 3 * time.Second, "", 0, 3, true},
		{"and gusts", 3 * time.Second, "", 0, 50, true},
	} {
		if got := say(x.after, x.name, x.v, x.mph); got != x.want {
			t.Errorf("%s (%s %g, %d mph): got %v", x.what, x.name, x.v, x.mph, got)
		}
	}
}
