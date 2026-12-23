import { defineRailway, github, project, service, volume } from "railway/iac";
// This repository manages only its own resources in the environment. Other
// repositories export their own partial name.
// See https://docs.railway.com/infrastructure-as-code#multi-repo-projects
export const partial = "smpl";
export default defineRailway(() => {
  // The SQLite database and local uploads live here. Removing this declaration
  // detaches the volume, and the app would start with an empty database.
  const data = volume("smpl-volume", { region: "europe-west4-drams3a", sizeMB: 5000 });

  const smpl = service("smpl", {
    source: github("t0mtait/smpl", { branch: "master", checkSuites: false }),
    build: { buildEnvironment: "V3", builder: "DOCKERFILE", dockerfilePath: "Dockerfile" },
    deploy: { restartPolicyType: "ON_FAILURE", restartPolicyMaxRetries: 10 },
    volumeMounts: { "/app/data": data },
    replicas: { "europe-west4-drams3a": 1 },
    domains: [{ domain: "gosmpl.app", port: 3000 }],
  });

  return project("smpl", {
    variables: { managed: false },
    resources: [smpl, data],
  });
});
