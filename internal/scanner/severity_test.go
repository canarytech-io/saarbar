package scanner

import (
	"testing"

	"github.com/canarytech-io/saarbar/internal/store"
)

// A finding's level comes from the advisory's label, else its score by CVSS's ratings, else a
// distribution's priority, else it is unknown.
func TestSeverityFallsFromLabelToScoreToPriority(t *testing.T) {
	for _, c := range []struct {
		label, score, priority, want string
	}{
		{"MODERATE", "9.8", "", store.SeverityMedium},
		{"", "9.0", "", store.SeverityCritical},
		{"", " 7.5 ", "", store.SeverityHigh},
		{"", "4.0", "", store.SeverityMedium},
		{"", "0.1", "", store.SeverityLow},
		{"", "0", "", store.SeverityUnknown},
		{"", "not a score", "high", store.SeverityHigh},
		{"", "", "negligible", store.SeverityLow},
		{"", "", "", store.SeverityUnknown},
	} {
		score, have := parseScore(c.score)
		if got := severityOf(c.label, score, have, c.priority); got != c.want {
			t.Errorf("label %q, score %q, priority %q = %s, want %s", c.label, c.score, c.priority, got, c.want)
		}
	}
}
