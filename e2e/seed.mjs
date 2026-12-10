// Fills the tests' server through its API, as a person and a pipeline would: a project, and
// an SBOM uploaded to it twice, so that the subject has two checks on its timeline.  The
// stand-in scanner gives each component a vulnerability at each level, so the second check
// finds over a hundred at a level and the timeline's scale reaches three digits.  The setup
// ends once the threat graph holds the subject.
export const PROJECT = "shop";
export const SUBJECT = "shop-app";
export const VERSION = "production";

// sbom is a CycloneDX document of an npm application with count components, each but the
// first depending on the one before, so that the SBOM page draws its rings several deep.
export function sbom(count, serial) {
  const components = Array.from({length: count}, (_, i) => ({
    type: "library", "bom-ref": `pkg:npm/pkg-${i}@1.${i}.0`, name: `pkg-${i}`,
    version: `1.${i}.0`, purl: `pkg:npm/pkg-${i}@1.${i}.0`,
    licenses: [{license: {id: i % 3 ? "MIT" : "Apache-2.0"}}],
  }));
  const root = "pkg:npm/shop-app@2.0.0";
  return {
    bomFormat: "CycloneDX", specVersion: "1.5", version: 1,
    serialNumber: `urn:uuid:00000000-0000-4000-8000-${String(serial).padStart(12, "0")}`,
    metadata: {component: {type: "application", "bom-ref": root, name: SUBJECT, version: "2.0.0"}},
    components,
    dependencies: [
      {ref: root, dependsOn: components.slice(0, 5).map((c) => c["bom-ref"])},
      ...components.map((c, i) => ({ref: c["bom-ref"],
        dependsOn: i + 5 < count ? [components[i + 5]["bom-ref"]] : []})),
    ],
  };
}

async function call(base, method, path, body) {
  const res = await fetch(base + path, {method, headers: {"Content-Type": "application/json"},
    body: JSON.stringify(body)});
  if (!res.ok && res.status !== 409) {
    throw new Error(`${method} ${path}: ${res.status} ${await res.text()}`);
  }
  return res;
}

export default async function seed(config) {
  const base = config.projects[0].use.baseURL;
  await call(base, "POST", "/v1/projects", {slug: PROJECT, name: "Shop"});
  const path = `/v1/vulns/${SUBJECT}/${VERSION}/sbom?project=${PROJECT}`;
  await call(base, "PUT", path, sbom(12, 1));
  await call(base, "PUT", path, sbom(120, 2));
  const asset = encodeURIComponent(`${SUBJECT}/${VERSION}`);
  for (let tries = 0; ; tries++) {
    if ((await fetch(`${base}/v1/graph?asset=${asset}`)).ok) return;
    if (tries === 90) throw new Error("the threat graph never held the subject");
    await new Promise((r) => setTimeout(r, 1000));
  }
}
