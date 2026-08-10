import { NestFactory } from '@nestjs/core'
import { AppModule } from './app.module'

async function bootstrap() {
  // Service B không cần HTTP server, chỉ chạy worker
  const app = await NestFactory.createApplicationContext(AppModule)
  console.log('Notification Service running — listening to NATS...')
}
bootstrap()
