// Test ortamı için zorunlu env'ler — gerçek .env'i taklit ediyoruz.
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret-min-32-chars-aaaaaaaaaaaaaaaa';
process.env.JWT_EXPIRES_IN = '1h';
process.env.PORT = '0';
process.env.ALLOWED_ORIGINS = '';
