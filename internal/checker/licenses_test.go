package checker

import (
	"bytes"
	"context"
	"log/slog"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/canarytech-io/saarbar/internal/metrics"
	"github.com/canarytech-io/saarbar/internal/scanner"
	"github.com/canarytech-io/saarbar/internal/store"
)

// A scan that cannot read the licences is made again without them: the check succeeds, the
// log says what was missed, and the check is counted with how it ended.
func TestACheckSucceedsWithoutTheLicencesItCouldNotRead(t *testing.T) {
	if _, err := exec.LookPath("sh"); err != nil {
		t.Skip("no sh")
	}
	fake := filepath.Join(t.TempDir(), "osv-scanner")
	script := `#!/bin/sh
case "$*" in
  *--licenses*) echo "deps.dev is out of reach" >&2; exit 2;;
esac
echo '{"results": [{"source": {"path": "'"$PWD"'/go.mod", "type": "lockfile"},
  "packages": [{"package": {"name": "example.org/a", "version": "1.0.0", "ecosystem": "Go"}}]}]}'
`
	if err := os.WriteFile(fake, []byte(script), 0o755); err != nil {
		t.Fatal(err)
	}
	s, b := newStoreAt(t, local(t))
	var log bytes.Buffer
	set := metrics.New()
	c := &Checker{Store: s, Scanner: &scanner.Scanner{Path: fake, Licenses: true}, Workdir: t.TempDir(),
		Timeout: time.Minute, Log: slog.New(slog.NewTextHandler(&log, nil)), Metrics: set}
	id, _ := s.QueueCheck(b.ID, store.TriggerManual)
	if err := c.Run(context.Background(), id, b); err != nil {
		t.Fatal(err)
	}
	if got, _ := s.Check(id); got.Status != store.StatusSucceeded {
		t.Fatalf("check = %+v", got)
	}
	if !strings.Contains(log.String(), "scanned without the licences") || !strings.Contains(log.String(), "out of reach") {
		t.Errorf("the log says nothing of the licences:\n%s", log.String())
	}
	var out bytes.Buffer
	set.Write(metrics.NewWriter(&out))
	if !strings.Contains(out.String(), `checks_total{status="succeeded"} 1`) {
		t.Errorf("the check was not counted:\n%s", out.String())
	}
}
