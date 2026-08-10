import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'
import { Order } from './order.entity'
import { OutboxEvent } from './outbox-event.entity'
import { OrdersModule } from './orders.module'

@Module({
  imports: [
    TypeOrmModule.forRoot({
      type: 'postgres',
      host: 'localhost',
      port: 5433,
      username: 'app',
      password: 'app',
      database: 'app',
      entities: [Order, OutboxEvent],
      synchronize: true,
    }),
    OrdersModule,
  ],
})
export class AppModule {}
