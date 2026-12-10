package scanner

import (
	"context"
	"testing"
)

// The version is what follows the colon of the scanner's first line, or that line whole.
func TestVersionReadsTheScannersFirstLine(t *testing.T) {
	for script, want := range map[string]string{
		"echo 'osv-scanner version: 2.5.1'; echo 'commit: n/a'": "2.5.1",
		"echo ' 2.5.1 '": "2.5.1",
	} {
		path, _ := fakeScanner(t, script)
		got, err := New(path).Version(context.Background())
		if err != nil || got != want {
			t.Errorf("%s: version %q, %v; want %q", script, got, err, want)
		}
	}
	path, _ := fakeScanner(t, "exit 3")
	if _, err := New(path).Version(context.Background()); err == nil {
		t.Error("a scanner that fails gave a version")
	}
}
