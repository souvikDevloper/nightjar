import { describe, it } from 'node:test';
import assert from 'node:assert';
import { loadConfig, type Config } from '../src/config.ts';

describe('loadConfig', () => {
  it('loads a valid config', () => {
    const env = {
      NIGHTJAR_TARGET_DIR: '/path/to/repo',
      NIGHTJAR_TARGET_REPO: 'owner/repo',
      NIGHTJAR_MAX_USD: '10.50',
      NIGHTJAR_TIRION_MODEL: 'model-1',
      NIGHTJAR_AGENT_MODEL: 'model-2',
      SONAR_TOKEN: 'secret-token',
      SONAR_ORG: 'org-1',
      SONAR_PROJECT_KEY: 'project-1',
    };

    const config = loadConfig(env);

    assert.strictEqual(config.targetDir, '/path/to/repo');
    assert.strictEqual(config.targetRepo, 'owner/repo');
    assert.strictEqual(config.baseBranch, 'master');
    assert.strictEqual(config.runsDir, 'runs');
    assert.strictEqual(config.maxUsd, 10.50);
    assert.strictEqual(config.maxRepairs, 2);
    assert.strictEqual(config.tirionModel, 'model-1');
    assert.strictEqual(config.agentModel, 'model-2');
    assert.strictEqual(config.providerProfile, 'bedrock');
    assert.strictEqual(config.awsRegion, 'us-east-1');
    assert.strictEqual(config.sonarToken, 'secret-token');
    assert.strictEqual(config.sonarOrg, 'org-1');
    assert.strictEqual(config.sonarProjectKey, 'project-1');
  });

  it('uses default values', () => {
    const env = {
      NIGHTJAR_TARGET_DIR: '/path',
      NIGHTJAR_TARGET_REPO: 'owner/repo',
      NIGHTJAR_MAX_USD: '5',
    };

    const config = loadConfig(env);

    assert.strictEqual(config.baseBranch, 'master');
    assert.strictEqual(config.runsDir, 'runs');
    assert.strictEqual(config.maxRepairs, 2);
    assert.strictEqual(config.providerProfile, 'bedrock');
    assert.strictEqual(config.awsRegion, 'us-east-1');
  });

  it('allows custom base branch and runs dir', () => {
    const env = {
      NIGHTJAR_TARGET_DIR: '/path',
      NIGHTJAR_TARGET_REPO: 'owner/repo',
      NIGHTJAR_MAX_USD: '5',
      NIGHTJAR_BASE_BRANCH: 'main',
      NIGHTJAR_RUNS_DIR: 'custom-runs',
    };

    const config = loadConfig(env);

    assert.strictEqual(config.baseBranch, 'main');
    assert.strictEqual(config.runsDir, 'custom-runs');
  });

  it('allows custom max repairs', () => {
    const env = {
      NIGHTJAR_TARGET_DIR: '/path',
      NIGHTJAR_TARGET_REPO: 'owner/repo',
      NIGHTJAR_MAX_USD: '5',
      NIGHTJAR_MAX_REPAIRS: '5',
    };

    const config = loadConfig(env);

    assert.strictEqual(config.maxRepairs, 5);
  });

  it('allows custom provider profile and region', () => {
    const env = {
      NIGHTJAR_TARGET_DIR: '/path',
      NIGHTJAR_TARGET_REPO: 'owner/repo',
      NIGHTJAR_MAX_USD: '5',
      NIGHTJAR_PROVIDER_PROFILE: 'openai',
      AWS_REGION: 'us-west-2',
    };

    const config = loadConfig(env);

    assert.strictEqual(config.providerProfile, 'openai');
    assert.strictEqual(config.awsRegion, 'us-west-2');
  });
});

describe('loadConfig validation', () => {
  it('rejects missing NIGHTJAR_TARGET_DIR', () => {
    const env = {
      NIGHTJAR_TARGET_REPO: 'owner/repo',
      NIGHTJAR_MAX_USD: '5',
    };

    assert.throws(() => {
      loadConfig(env);
    }, /NIGHTJAR_TARGET_DIR is required/);
  });

  it('rejects missing NIGHTJAR_TARGET_REPO', () => {
    const env = {
      NIGHTJAR_TARGET_DIR: '/path',
      NIGHTJAR_MAX_USD: '5',
    };

    assert.throws(() => {
      loadConfig(env);
    }, /NIGHTJAR_TARGET_REPO is required/);
  });

  it('rejects missing NIGHTJAR_MAX_USD', () => {
    const env = {
      NIGHTJAR_TARGET_DIR: '/path',
      NIGHTJAR_TARGET_REPO: 'owner/repo',
    };

    assert.throws(() => {
      loadConfig(env);
    }, /NIGHTJAR_MAX_USD is required/);
  });

  it('rejects non-positive NIGHTJAR_MAX_USD', () => {
    const env = {
      NIGHTJAR_TARGET_DIR: '/path',
      NIGHTJAR_TARGET_REPO: 'owner/repo',
      NIGHTJAR_MAX_USD: '0',
    };

    assert.throws(() => {
      loadConfig(env);
    }, /NIGHTJAR_MAX_USD must be a positive number/);
  });

  it('rejects negative NIGHTJAR_MAX_USD', () => {
    const env = {
      NIGHTJAR_TARGET_DIR: '/path',
      NIGHTJAR_TARGET_REPO: 'owner/repo',
      NIGHTJAR_MAX_USD: '-5',
    };

    assert.throws(() => {
      loadConfig(env);
    }, /NIGHTJAR_MAX_USD must be a positive number/);
  });

  it('rejects invalid number for NIGHTJAR_MAX_USD', () => {
    const env = {
      NIGHTJAR_TARGET_DIR: '/path',
      NIGHTJAR_TARGET_REPO: 'owner/repo',
      NIGHTJAR_MAX_USD: 'not-a-number',
    };

    assert.throws(() => {
      loadConfig(env);
    }, /NIGHTJAR_MAX_USD must be a positive number/);
  });

  it('rejects "10abc" for NIGHTJAR_MAX_USD', () => {
    const env = {
      NIGHTJAR_TARGET_DIR: '/path',
      NIGHTJAR_TARGET_REPO: 'owner/repo',
      NIGHTJAR_MAX_USD: '10abc',
    };

    assert.throws(() => {
      loadConfig(env);
    }, /NIGHTJAR_MAX_USD must be a positive number/);
  });

  it('rejects Infinity for NIGHTJAR_MAX_USD', () => {
    const env = {
      NIGHTJAR_TARGET_DIR: '/path',
      NIGHTJAR_TARGET_REPO: 'owner/repo',
      NIGHTJAR_MAX_USD: 'Infinity',
    };

    assert.throws(() => {
      loadConfig(env);
    }, /NIGHTJAR_MAX_USD must be a positive number/);
  });

  it('rejects invalid NIGHTJAR_MAX_REPAIRS', () => {
    const env = {
      NIGHTJAR_TARGET_DIR: '/path',
      NIGHTJAR_TARGET_REPO: 'owner/repo',
      NIGHTJAR_MAX_USD: '5',
      NIGHTJAR_MAX_REPAIRS: '10',
    };

    assert.throws(() => {
      loadConfig(env);
    }, /NIGHTJAR_MAX_REPAIRS must be between 0 and 5/);
  });

  it('rejects negative NIGHTJAR_MAX_REPAIRS', () => {
    const env = {
      NIGHTJAR_TARGET_DIR: '/path',
      NIGHTJAR_TARGET_REPO: 'owner/repo',
      NIGHTJAR_MAX_USD: '5',
      NIGHTJAR_MAX_REPAIRS: '-1',
    };

    assert.throws(() => {
      loadConfig(env);
    }, /NIGHTJAR_MAX_REPAIRS must be between 0 and 5/);
  });

  it('rejects non-integer NIGHTJAR_MAX_REPAIRS', () => {
    const env = {
      NIGHTJAR_TARGET_DIR: '/path',
      NIGHTJAR_TARGET_REPO: 'owner/repo',
      NIGHTJAR_MAX_USD: '5',
      NIGHTJAR_MAX_REPAIRS: '2.5',
    };

    assert.throws(() => {
      loadConfig(env);
    }, /NIGHTJAR_MAX_REPAIRS must be between 0 and 5/);
  });

  it('rejects case-insensitive forbidden repo', () => {
    const env = {
      NIGHTJAR_TARGET_DIR: '/path',
      NIGHTJAR_TARGET_REPO: 'React-Hook-Form/React-Hook-Form',
      NIGHTJAR_MAX_USD: '5',
    };

    assert.throws(() => {
      loadConfig(env);
    }, /NIGHTJAR_TARGET_REPO may not be/i);
  });

  it('rejects invalid repo format', () => {
    const env = {
      NIGHTJAR_TARGET_DIR: '/path',
      NIGHTJAR_TARGET_REPO: 'not-a-repo',
      NIGHTJAR_MAX_USD: '5',
    };

    assert.throws(() => {
      loadConfig(env);
    }, /NIGHTJAR_TARGET_REPO must be in format owner\/name/);
  });

  it('rejects react-hook-form/react-hook-form repo', () => {
    const env = {
      NIGHTJAR_TARGET_DIR: '/path',
      NIGHTJAR_TARGET_REPO: 'react-hook-form/react-hook-form',
      NIGHTJAR_MAX_USD: '5',
    };

    assert.throws(() => {
      loadConfig(env);
    }, /NIGHTJAR_TARGET_REPO may not be react-hook-form\/react-hook-form/);
  });

  it('reports all missing required fields at once', () => {
    const env = {};

    assert.throws(() => {
      loadConfig(env);
    }, /NIGHTJAR_TARGET_DIR is required; NIGHTJAR_TARGET_REPO is required; NIGHTJAR_MAX_USD is required/);
  });

  it('does not include secret values in error messages', () => {
    const env = {
      NIGHTJAR_TARGET_DIR: '/path',
      NIGHTJAR_MAX_USD: '5',
      SONAR_TOKEN: 'super-secret-token',
    };

    assert.throws(() => {
      loadConfig(env);
    }, (err) => {
      assert.ok(err instanceof Error);
      return !err.message.includes('super-secret-token');
    });
  });
});

describe('loadConfig immutability', () => {
  it('returns frozen config', () => {
    const env = {
      NIGHTJAR_TARGET_DIR: '/path',
      NIGHTJAR_TARGET_REPO: 'owner/repo',
      NIGHTJAR_MAX_USD: '5',
    };

    const config = loadConfig(env) as Config & { targetDir?: string };

    assert.throws(() => {
      config.targetDir = 'changed';
    });
  });

  it('checks the pace', () => {
    const env = { NIGHTJAR_TARGET_DIR: '/x', NIGHTJAR_TARGET_REPO: 'me/fork', NIGHTJAR_MAX_USD: '5' };
    assert.strictEqual(loadConfig(env).secondsPerFile, 0);
    assert.strictEqual(loadConfig({ ...env, NIGHTJAR_SECONDS_PER_FILE: '240' }).secondsPerFile, 240);
    assert.throws(() => loadConfig({ ...env, NIGHTJAR_SECONDS_PER_FILE: 'fast' }), /NIGHTJAR_SECONDS_PER_FILE/);
  });
});
