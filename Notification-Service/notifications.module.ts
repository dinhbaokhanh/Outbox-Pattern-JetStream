import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'
import { ProcessedEvent } from './processed-event.entity'
import { Notification } from './notification.entity'
import { OrderConsumerWorker } from './order-consumer.worker'

@Module({
  imports: [TypeOrmModule.forFeature([ProcessedEvent, Notification])],
  providers: [OrderConsumerWorker],
})
export class NotificationsModule {}
