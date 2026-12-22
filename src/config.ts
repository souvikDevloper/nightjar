export interface Config {
  targetDir: string;
  targetRepo: string;
  baseBranch: string;
  runsDir: string;
  maxUsd: number;
  maxRepairs: number;
  tirionModel: string | undefined;
  agentModel: string | undefined;
  providerProfile: string;
  awsRegion: string;
  sonarToken: string | undefined;
  sonarOrg: string | undefined;
  sonarProjectKey: string | undefined;
}

const FORBIDDEN_REPOS_LOWER = ['react-hook-form/react-hook-form'];

export function loadConfig(env: Record<string, string | undefined>): Config {
  const errors: string[] = [];

  const targetDir = env.NIGHTJAR_TARGET_DIR;
  if (!targetDir) {
    errors.push('NIGHTJAR_TARGET_DIR is required');
  }

  const targetRepo = env.NIGHTJAR_TARGET_REPO;
  if (!targetRepo) {
    errors.push('NIGHTJAR_TARGET_REPO is required');
  } else {
    // Check format: must be owner/name
    if (!/^[-a-zA-Z0-9_]+\/[-a-zA-Z0-9_.]+$/.test(targetRepo) || !targetRepo.includes('/')) {
      errors.push('NIGHTJAR_TARGET_REPO must be in format owner/name');
    } else {
      // Case-insensitive forbidden repo check
      const lowerRepo = targetRepo.toLowerCase();
      if (FORBIDDEN_REPOS_LOWER.includes(lowerRepo)) {
        errors.push(`NIGHTJAR_TARGET_REPO may not be ${targetRepo}`);
      }
    }
  }

  const maxUsdStr = env.NIGHTJAR_MAX_USD;
  let maxUsd: number | undefined;
  if (!maxUsdStr) {
    errors.push('NIGHTJAR_MAX_USD is required');
  } else {
    const trimmed = maxUsdStr.trim();
    maxUsd = parseFloat(trimmed);
    // Reject non-numbers, non-positive, Infinity, and strings like "10abc"
    // parseFloat("10abc") returns 10, so we need to also check that the whole string parses
    if (
      isNaN(maxUsd) ||
      maxUsd <= 0 ||
      !isFinite(maxUsd) ||
      /^\d*\.?\d+$/.test(trimmed) === false
    ) {
      errors.push('NIGHTJAR_MAX_USD must be a positive number');
    }
  }

  const maxRepairsStr = env.NIGHTJAR_MAX_REPAIRS || '2';
  let maxRepairs: number | undefined;
  const parsedRepairs = parseInt(maxRepairsStr, 10);
  if (isNaN(parsedRepairs) || parsedRepairs < 0 || parsedRepairs > 5 || maxRepairsStr.trim() !== String(parsedRepairs)) {
    errors.push('NIGHTJAR_MAX_REPAIRS must be between 0 and 5');
  } else {
    maxRepairs = parsedRepairs;
  }

  if (errors.length > 0) {
    throw new Error(errors.join('; '));
  }

  const config: Config = {
    targetDir: targetDir!,
    targetRepo: targetRepo!,
    baseBranch: env.NIGHTJAR_BASE_BRANCH || 'master',
    runsDir: env.NIGHTJAR_RUNS_DIR || 'runs',
    maxUsd: maxUsd!,
    maxRepairs: maxRepairs!,
    tirionModel: env.NIGHTJAR_TIRION_MODEL,
    agentModel: env.NIGHTJAR_AGENT_MODEL,
    providerProfile: env.NIGHTJAR_PROVIDER_PROFILE || 'bedrock',
    awsRegion: env.AWS_REGION || 'us-east-1',
    sonarToken: env.SONAR_TOKEN,
    sonarOrg: env.SONAR_ORG,
    sonarProjectKey: env.SONAR_PROJECT_KEY,
  };

  return Object.freeze(config) as Config;
}
