import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'
import { ProcessedEvent } from './processed-event.entity'
import { Notification } from './notification.entity'
import { NotificationsModule } from './notifications.module'

@Module({
  imports: [
    TypeOrmModule.forRoot({
      type: 'postgres',
      host: 'localhost',
      port: 5433,
      username: 'app',
      password: 'app',
      database: 'app',
      entities: [ProcessedEvent, Notification],
      synchronize: true,
    }),
    NotificationsModule,
  ],
})
export class AppModule {}
