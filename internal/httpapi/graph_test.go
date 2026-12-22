package httpapi

import (
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/canarytech-io/saarbar/internal/graph"
	"github.com/canarytech-io/saarbar/internal/store"
)

func TestABranchsViewOfTheGraph(t *testing.T) {
	_, s, _ := setup(t)
	b, _ := s.FindBranch("acme-api", "main")
	check, _ := s.QueueCheck(b.ID, store.TriggerSchedule)
	if err := s.CompleteCheck(check, store.Result{Revision: "abc",
		Findings: []store.Finding{{OSVID: "GHSA-1", Aliases: []string{"CVE-2026-1"}, Ecosystem: "npm", Package: "lodash",
			Version: "4.17.20", FixedVersion: "4.17.21", Severity: store.SeverityHigh, Summary: "Prototype pollution"}},
		Packages: []store.Package{{Ecosystem: "npm", Name: "lodash", Version: "4.17.20", SourcePath: "package-lock.json"}}}); err != nil {
		t.Fatal(err)
	}
	g, err := graph.Open(context.Background(), graph.SQLite, "", s.DB())
	if err != nil {
		t.Fatal(err)
	}
	if _, err := (&graph.Builder{Store: s, Graph: g}).Build(context.Background(), time.Now()); err != nil {
		t.Fatal(err)
	}
	srv := &Server{Store: s, Trigger: &trigger{}, Token: token, DefaultPeriod: time.Hour, Graph: g,
		Timezone: "Europe/Paris", Log: slog.New(slog.NewTextHandler(io.Discard, nil))}
	ts := httptest.NewServer(srv.Handler())
	defer ts.Close()

	res, raw := send(t, "GET", ts.URL+"/v1/graph?asset=acme-api/main", token, "")
	if res.StatusCode != http.StatusOK {
		t.Fatalf("branch view = %d: %s", res.StatusCode, raw)
	}
	var answer GraphAnswer
	if err := json.Unmarshal([]byte(raw), &answer); err != nil {
		t.Fatal(err)
	}
	var ids []string
	for _, n := range answer.Nodes {
		ids = append(ids, n.ID)
	}
	for _, want := range []string{"asset:acme-api/main", "version:npm/lodash@4.17.20", "threat:CVE-2026-1", "mitigation:npm/lodash@4.17.21"} {
		if !slices.Contains(ids, want) {
			t.Errorf("branch view lacks %s: %v", want, ids)
		}
	}
	if answer.Center != "asset:acme-api/main" || answer.Revision.Revision == 0 {
		t.Errorf("answer = %s, revision %+v", answer.Center, answer.Revision)
	}
	// A branch the graph does not hold yet is said so, with when the graph was built.
	if res, raw := send(t, "GET", ts.URL+"/v1/graph?asset=nobody/main", token, ""); res.StatusCode != http.StatusNotFound ||
		!strings.Contains(string(raw), "nobody/main is not in the graph yet: a branch is added at the first rebuild after it is watched, and the graph was last built 1m ago.") {
		t.Errorf("unknown branch = %d %s, want 404 saying why", res.StatusCode, raw)
	}
	if res, _ := send(t, "GET", ts.URL+"/v1/graph", token, ""); res.StatusCode != http.StatusBadRequest {
		t.Errorf("nothing named = %d, want 400", res.StatusCode)
	}
	// The explorer offers the paths and the network of a branch, and the flow of every
	// branch, the paths and the flow drawn by scripts of their own.
	res, page := send(t, "GET", ts.URL+"/graph?asset=acme-api/main", token, "")
	if res.StatusCode != http.StatusOK || !strings.Contains(string(page), `data-view="paths"`) ||
		!strings.Contains(string(page), `<script defer src="/static/paths.js"></script>`) {
		t.Errorf("explorer = %d, without the paths view", res.StatusCode)
	}
	if !strings.Contains(string(page), `data-view="flow"`) ||
		!strings.Contains(string(page), `<script defer src="/static/flow.js"></script>`) {
		t.Error("explorer without the flow view")
	}
}

// /graph renders the branches the threat graph holds, limited to those the reader sees: a
// branch added after the last rebuild is absent, and a person with a role on one project
// sees that project's branches only.
func TestTheExplorerKnowsTheBranchesInTheGraph(t *testing.T) {
	s, err := store.Open(filepath.Join(t.TempDir(), "db"))
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	shop, err := s.AddProject("shop", "Shop", owner)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := s.AddGrant("viewer", projectAdder, "", shop.ID, owner); err != nil {
		t.Fatal(err)
	}
	branch := func(project int64, repository string) {
		t.Helper()
		id, err := s.EnsureRepository(project, repository, "https://git.example.org/"+repository)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := s.AddBranch(id, "main", nil); err != nil {
			t.Fatal(err)
		}
		b, _ := s.FindBranch(repository, "main")
		checkWith(t, s, b)
	}
	branch(shop.ID, "shop-api")
	branch(store.Unassigned, "secret-api")
	g, err := graph.Open(context.Background(), graph.SQLite, "", s.DB())
	if err != nil {
		t.Fatal(err)
	}
	if _, err := (&graph.Builder{Store: s, Graph: g}).Build(context.Background(), time.Now()); err != nil {
		t.Fatal(err)
	}
	branch(shop.ID, "late-api") // added after the build

	who := &signer{store: s}
	w := settingsWorld{store: s, who: who, ts: who.serve(t, &Server{Store: s, Trigger: &trigger{}, DefaultPeriod: time.Hour,
		Timezone: "UTC", Owners: []string{owner}, Graph: g, Log: slog.New(slog.NewTextHandler(io.Discard, nil))})}
	for login, want := range map[string]string{owner: `["secret-api/main","shop-api/main"]`, projectAdder: `["shop-api/main"]`} {
		res, page := w.send(t, login, "GET", "/graph", "")
		if res.StatusCode != http.StatusOK || !strings.Contains(string(page), `<script type="application/json" id="graph-assets">`+want+`</script>`) {
			t.Errorf("explorer for %s = %d, want the graph's branches %s", login, res.StatusCode, want)
		}
	}

	// When the branch records or the threat graph's nodes cannot be read, /graph answers 500
	// rather than render an incomplete branch list.
	if _, err := s.DB().Exec(`ALTER TABLE branch RENAME TO branch_gone`); err != nil {
		t.Fatal(err)
	}
	if res, _ := w.send(t, projectAdder, "GET", "/graph", ""); res.StatusCode != http.StatusInternalServerError {
		t.Errorf("explorer without the branches = %d, want 500", res.StatusCode)
	}
	if _, err := s.DB().Exec(`DROP TABLE graph_node`); err != nil {
		t.Fatal(err)
	}
	if res, _ := w.send(t, owner, "GET", "/graph", ""); res.StatusCode != http.StatusInternalServerError {
		t.Errorf("explorer without the graph's nodes = %d, want 500", res.StatusCode)
	}
}
