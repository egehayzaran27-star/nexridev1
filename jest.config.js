module.exports = {
    testEnvironment: 'node',
    testMatch: ['**/tests/**/*.test.js'],
    collectCoverageFrom: [
        'src/**/*.js',
        'server.js',
        '!src/config/env.js', // process.exit içerir
    ],
    coverageDirectory: 'coverage',
    coverageReporters: ['text', 'lcov'],
    setupFiles: ['<rootDir>/tests/setup.js'],
    setupFilesAfterEnv: ['<rootDir>/tests/setupAfterEnv.js'],
};
