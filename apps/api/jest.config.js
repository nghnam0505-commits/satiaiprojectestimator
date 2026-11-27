/** Unit test – không cần database. */
module.exports = {
  rootDir: 'src',
  testRegex: '.*\\.spec\\.ts$',
  transform: { '^.+\\.ts$': ['ts-jest', { tsconfig: '<rootDir>/../tsconfig.json' }] },
  moduleNameMapper: {
    '^@sati/shared-types$': '<rootDir>/../../../packages/shared-types/src',
    '^@sati/calculation-engine$': '<rootDir>/../../../packages/calculation-engine/src',
  },
  testEnvironment: 'node',
};
