import { readFileSync } from "node:fs";
import { normalizeIssue } from "./issues.js";

const PAGE_SIZE = 100;
const MAX_PAGES = 10;

async function fetchPage({ host, projectKey, token }, page, fetchImpl) {
  const url = `${host}/api/issues/search?componentKeys=${encodeURIComponent(projectKey)}&resolved=false&ps=${PAGE_SIZE}&p=${page}`;
  const headers = token ? { Authorization: `Bearer ${token}` } : {};
  const response = await fetchImpl(url, { headers });
  if (!response.ok) throw new Error(`SonarQube Cloud answered ${response.status} for project ${projectKey}`);
  return response.json();
}

/** All open issues of a SonarQube Cloud project, normalised. */
export async function fetchSonarIssues(sonar, fetchImpl = fetch) {
  if (!sonar.projectKey) throw new Error("TARGET_SONAR_PROJECT is not set");
  const issues = [];
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const body = await fetchPage(sonar, page, fetchImpl);
    issues.push(...(body.issues ?? []));
    const total = body.total ?? body.paging?.total ?? 0;
    if (page * PAGE_SIZE >= total) break;
  }
  return issues.map(normalizeIssue);
}

export function loadFixtureIssues(path) {
  const body = JSON.parse(readFileSync(path, "utf8"));
  return (body.issues ?? body).map(normalizeIssue);
}
