import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'
import { Order } from './order.entity'
import { OutboxEvent } from './outbox-event.entity'
import { OrdersService } from './orders.service'
import { OrdersController } from './orders.controller'
import { OutboxPublisherWorker } from './outbox-publisher.worker'

@Module({
  imports: [TypeOrmModule.forFeature([Order, OutboxEvent])],
  controllers: [OrdersController],
  providers: [OrdersService, OutboxPublisherWorker],
})
export class OrdersModule {}
