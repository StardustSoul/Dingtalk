import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    // 保留原始请求体，企业微信回调需要解析 XML body
    rawBody: true,
  });

  // 启用 CORS，允许前端跨域访问
  app.enableCors({
    origin: ['http://localhost:5173', 'http://127.0.0.1:5173'],
    methods: 'GET,HEAD,PUT,PATCH,POST,DELETE',
    credentials: true,
  });

  // API 全局前缀
  app.setGlobalPrefix('api');

  const port = process.env.PORT || 3000;
  await app.listen(port);
  console.log(`🚀 服务启动成功: http://localhost:${port}`);
  console.log(`📋 API 文档: http://localhost:${port}/api/robots`);
}

bootstrap();
