const base = require('../../jest.config.base.js');

module.exports = {
  ...base,
  // La base sólo busca `*.test.js|ts`; acá también los de `.tsx`.
  testMatch: ['<rootDir>/src/**/*.test.{js,ts,tsx}'],
  moduleNameMapper: {
    ...base.moduleNameMapper,
    '^@ohif/([^/]+)/src/(.*)$': '<rootDir>/../../platform/$1/src/$2',
    '@ohif/(.*)': '<rootDir>/../../platform/$1/src',
  },
};
