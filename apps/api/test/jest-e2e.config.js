/** Integration test – cần PostgreSQL (DATABASE_URL_TEST hoặc DATABASE_URL). */
module.exports = {
  rootDir: '..',
  testRegex: 'test/.*\\.e2e-spec\\.ts$',
  transform: { '^.+\\.ts$': ['ts-jest', { tsconfig: '<rootDir>/tsconfig.json' }] },
  moduleNameMapper: {
    '^@sati/shared-types$': '<rootDir>/../../packages/shared-types/src',
    '^@sati/calculation-engine$': '<rootDir>/../../packages/calculation-engine/src',
  },
  testEnvironment: 'node',
  testTimeout: 30000,
  globalSetup: '<rootDir>/test/global-setup.ts',
  testSequencer: '<rootDir>/test/sequencer.js',
};
