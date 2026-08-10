import { Injectable, Logger, OnModuleInit } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { Repository } from 'typeorm'
import { connect, JSONCodec, AckPolicy, DeliverPolicy } from 'nats'
import { ProcessedEvent } from './processed-event.entity'
import { Notification } from './notification.entity'

@Injectable()
export class OrderConsumerWorker implements OnModuleInit {
  private readonly logger = new Logger(OrderConsumerWorker.name)
  private codec = JSONCodec()

  constructor(
    @InjectRepository(ProcessedEvent) private processedRepo: Repository<ProcessedEvent>,
    @InjectRepository(Notification) private notificationRepo: Repository<Notification>,
  ) {}

  async onModuleInit() {
    const nc = await connect({ servers: 'localhost:4222' })
    const jsm = await nc.jetstreamManager()
    const js = nc.jetstream()

    // Durable consumer: NATS nhớ vị trí đã đọc tới đâu, kể cả service B restart
    await jsm.consumers
      .add('ORDERS', {
        durable_name: 'notification-service',
        ack_policy: AckPolicy.Explicit,
        deliver_policy: DeliverPolicy.All,
      })
      .catch(() => {}) // đã tồn tại thì bỏ qua

    const consumer = await js.consumers.get('ORDERS', 'notification-service')
    const messages = await consumer.consume()

    for await (const msg of messages) {
      const data: any = this.codec.decode(msg.data)
      await this.handleEvent(data)
      msg.ack() // chỉ ACK sau khi xử lý xong -> nếu crash giữa chừng, JetStream sẽ gửi lại
    }
  }

  private async handleEvent(data: {
    eventId: string
    orderId: string
    productName: string
  }) {
    // --- INBOX CHECK: đã xử lý event này chưa? ---
    const existing = await this.processedRepo.findOneBy({ eventId: data.eventId })
    if (existing) {
      this.logger.warn(`Skip duplicate event ${data.eventId}`)
      return
    }

    await this.notificationRepo.save({
      orderId: data.orderId,
      message: `Order ${data.productName} created!`,
    })
    await this.processedRepo.save({ eventId: data.eventId })
    this.logger.log(`Processed event ${data.eventId}`)
  }
}
