export interface RobotsRule {
  allow: boolean;
  pattern: string;
  sourceLength: number;
}

export interface RobotsPolicy {
  rules: RobotsRule[];
  sitemapUrls: string[];
  matchedAgents: string[];
}

interface RobotsGroup {
  agents: string[];
  rules: RobotsRule[];
  hasRules: boolean;
}

const DEFAULT_USER_AGENT_TOKEN = "adsyntraresearchbot";

function stripComment(line: string): string {
  const hashIndex = line.indexOf("#");
  return (hashIndex >= 0 ? line.slice(0, hashIndex) : line).trim();
}

function parseRulePattern(rawValue: string): string | null {
  const pattern = rawValue.trim();
  if (!pattern || !pattern.startsWith("/")) return null;
  return pattern;
}

export function parseRobotsTxt(
  content: string,
  userAgentToken = DEFAULT_USER_AGENT_TOKEN,
): RobotsPolicy {
  const groups: RobotsGroup[] = [];
  const sitemapUrls: string[] = [];
  let currentGroup: RobotsGroup | null = null;

  for (const rawLine of content.split(/\r?\n/)) {
    const line = stripComment(rawLine);
    if (!line) continue;
    const separatorIndex = line.indexOf(":");
    if (separatorIndex <= 0) continue;

    const directive = line.slice(0, separatorIndex).trim().toLowerCase();
    const value = line.slice(separatorIndex + 1).trim();

    if (directive === "sitemap") {
      if (value && sitemapUrls.length < 10) sitemapUrls.push(value);
      continue;
    }

    if (directive === "user-agent") {
      const agent = value.toLowerCase();
      if (!agent) continue;
      if (!currentGroup || currentGroup.hasRules) {
        currentGroup = { agents: [], rules: [], hasRules: false };
        groups.push(currentGroup);
      }
      currentGroup.agents.push(agent);
      continue;
    }

    if ((directive === "allow" || directive === "disallow") && currentGroup) {
      const pattern = parseRulePattern(value);
      if (!pattern) continue;
      currentGroup.rules.push({
        allow: directive === "allow",
        pattern,
        sourceLength: Buffer.byteLength(pattern.replace(/[\*$]/g, ""), "utf8"),
      });
      currentGroup.hasRules = true;
    }
  }

  const normalizedAgent = userAgentToken.toLowerCase();
  const matchingGroups = groups.filter((group) =>
    group.agents.some((agent) => agent !== "*" && normalizedAgent.includes(agent)),
  );
  const selectedGroups = matchingGroups.length
    ? matchingGroups
    : groups.filter((group) => group.agents.includes("*"));

  const rules = selectedGroups.flatMap((group) => group.rules);
  const matchedAgents = selectedGroups.flatMap((group) => group.agents);
  return {
    rules,
    sitemapUrls: [...new Set(sitemapUrls)],
    matchedAgents: [...new Set(matchedAgents)],
  };
}

function robotsPatternToRegExp(pattern: string): RegExp | null {
  const terminalAnchor = pattern.endsWith("$");
  const body = terminalAnchor ? pattern.slice(0, -1) : pattern;
  const escaped = body.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*");
  try {
    return new RegExp(`^${escaped}${terminalAnchor ? "$" : ""}`);
  } catch {
    return null;
  }
}

/** RFC 9309 specificity: longest matching rule wins; Allow wins an equal-length tie. */
export function isPathAllowedByRobots(policy: RobotsPolicy, url: URL): boolean {
  if (url.pathname === "/robots.txt") return true;
  const target = `${url.pathname}${url.search}`;
  const matched = policy.rules
    .map((rule) => ({ rule, matcher: robotsPatternToRegExp(rule.pattern) }))
    .filter((entry) => entry.matcher?.test(target))
    .sort((left, right) => {
      if (right.rule.sourceLength !== left.rule.sourceLength) {
        return right.rule.sourceLength - left.rule.sourceLength;
      }
      if (left.rule.allow !== right.rule.allow) return left.rule.allow ? -1 : 1;
      return 0;
    })[0];

  return matched?.rule.allow ?? true;
}
