import { Injectable } from '@nestjs/common'
import { DataSource } from 'typeorm'
import { Order } from './order.entity'
import { OutboxEvent } from './outbox-event.entity'

@Injectable()
export class OrdersService {
  constructor(private dataSource: DataSource) {}

  async createOrder(productName: string, amount: number) {
    const queryRunner = this.dataSource.createQueryRunner()
    await queryRunner.connect()
    await queryRunner.startTransaction()

    try {
      const order = queryRunner.manager.create(Order, { productName, amount })
      await queryRunner.manager.save(order)

      const event = queryRunner.manager.create(OutboxEvent, {
        eventType: 'order.created',
        payload: { orderId: order.id, productName, amount },
      })
      await queryRunner.manager.save(event)

      // throw new Error('simulate crash after order, before commit')

      await queryRunner.commitTransaction()
      return order
    } catch (err) {
      await queryRunner.rollbackTransaction()
      throw err
    } finally {
      await queryRunner.release()
    }
  }
}
